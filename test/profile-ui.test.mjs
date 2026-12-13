import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {localize} from '../src/locale.ts';
const page=readFileSync('src/profile.html','utf8');
for(const lang of ['ru','hy','en'])test('Profile panels, verification and session controls in '+lang,async()=>{
 const nodes={},timers=new Map();
 const get=id=>nodes[id]??={dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},reset(){},elements:{namedItem:get}};
 const location={search:'',hash:'#help'};
 const data={name:'Anna S',email:'anna@example.test',other:0,ready:true,codeRemaining:0};
 const source=localize(page,'neva_lang='+lang).split('<script>')[1].split('run(async()=>{await load();')[0];
 const ui=runInNewContext(source+';({load,setPage,codeState})',{
  URLSearchParams,location,navigator:{},window:{addEventListener(){}},
  document:{getElementById:get,querySelector:get},
  fetch:async()=>({ok:true,json:async()=>data}),
  setTimeout(fn,time){timers.set(time,fn);return time},clearTimeout(id){timers.delete(id)}
 });
 await ui.load();
 assert.equal(get('avatar').textContent,'AS');
 assert.equal(get('support').hidden,false);
 assert.equal(get('personal').hidden,true);
 assert.equal(get('logout').hidden,true);
 assert.equal(get('verify').hidden,true);
 location.hash='#personal';ui.setPage();
 assert.equal(get('support').hidden,true);
 assert.equal(get('personal').hidden,false);
 data.other=2;data.codeRemaining=600000;
 await ui.load();
 assert.equal(get('logout').hidden,false);
 assert.equal(get('verify').hidden,false);
 assert.equal(get('send').hidden,true);
 timers.get(60000)();
 assert.equal(get('send').hidden,false);
 timers.get(600000)();
 assert.equal(get('verify').hidden,true);
 data.codeRemaining=0;data.verified=true;
 await ui.load();
 assert.equal(get('verification').hidden,true);
});
