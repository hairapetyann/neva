import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localize} from '../src/locale.ts';
const page=name=>readFileSync(new URL('../src/'+name+'.html',import.meta.url),'utf8');
const booking=page('booking'),home=page('home');
const match=new Function(booking.slice(booking.indexOf('function queueMatch'),booking.indexOf('const fixedQueue'))+';return queueMatch')();
const now=Date.parse('2026-12-13T21:00:00Z');
test('Owner counters link to separate queues and exclude personal visits',()=>{
 for(const status of ['pending','completed','confirmed']){
  assert.ok(home.includes('/booking?queue='+status+'#appointments'));
  const row={starts:now+60000,status,managing:true};
  assert.ok(match(row,status,now));
  assert.ok(!match({...row,managing:false},status,now));
  assert.ok(!match({...row,status:'cancelled'},status,now));
  assert.ok(!match({...row,starts:now-86400000},status,now));
  assert.equal(match({...row,starts:now+86400000},status,now),status==='pending');
 }
});
test('Today includes already started visits since midnight in Yerevan across branches',()=>{
 for(const salon of [1,2]){
  const row={salon,starts:now-3600000,status:'confirmed',managing:true};
  assert.ok(match(row,'confirmed',now));
  assert.ok(!match({...row,starts:row.starts-1},'confirmed',now));
  assert.ok(!match({...row,status:'pending'},'pending',now));
 }
});
test('Business menu points at existing pages, tabs and modules',()=>{
 const destinations=[...home.matchAll(/tile\('\/([^']+)'/g)];
 assert.ok(destinations.length>10);
 for(const [,path] of destinations){
  const url=new URL('/'+path,'https://example.test');
  const target=page(url.pathname.slice(1));
  const anchor=url.hash.slice(1)||url.searchParams.get('tab');
  if(anchor)assert.ok(target.includes('id="'+anchor+'"'),path);
 }
});
test('Translated business scripts remain executable',()=>{
 for(const name of ['home','studio','booking','manage'])for(const locale of ['hy','en']){
  const html=localize(page(name),'neva_lang='+locale);
  new Function(html.split('<script>')[1].split('</script>')[0]);
 }
});
