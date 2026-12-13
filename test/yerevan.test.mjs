import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {yerevan} from '../src/yerevan.ts';
const matches=runInNewContext(readFileSync('src/beauty-services.js','utf8')+';publicMatches');
const find=(query='',options={})=>matches(yerevan(),{query,terms:[query],max:Infinity,...options});
test('Public price lists are attributed, localized and distinct from bookable inventory',()=>{
 for(const lang of ['ru','hy','en']){
  const all=yerevan('neva_lang='+lang);
  assert.equal(new Set(all.map(s=>s.id)).size,10);
  assert.equal(all.flatMap(s=>s.services).length,60);
  for(const s of all){
   assert.match(s.phone,/^\+374\d{8}$/);
   assert.equal(new URL(s.source).origin,'https://emly.am');
   assert.ok(s.address&&s.name&&s.checked);
   for(const row of s.services){
    assert.ok(row.minutes>0&&row.price>0&&row.service);
    assert.ok(!row.serviceId&&!row.slots);
   }
  }
 }
 assert.equal(yerevan('',[yerevan()[0]]).length,9);
});
test('Filter public offers by salon, city address, service and price',()=>{
 for(const term of ['маникюр','manicure','մատնահարդարում'])assert.ok(find(term).length>=3);
 assert.equal(find('туманяна')[0].name,'Thai Home');
 assert.equal(find('thai home',{max:10000})[0].offers.length,1);
 assert.equal(find('',{id:'evn-2'}).length,1);
 assert.ok(find('',{order:'price'})[0].offers[0].price===2000);
});
test('Date, chosen master and availability exclude offline listings',()=>{
 for(const filter of [{day:'2027-02-13'},{free:true},{internal:true}])assert.equal(find('',filter).length,0);
});
