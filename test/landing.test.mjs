import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
class Element{
 children=[];value='';dataset={};get options(){return this.children}
 append(child){this.children.push(child)}
 add(child){if(!this.children.length)this.value=child.value;this.append(child)}
 replaceChildren(){this.children=[];this.value=''}
 setAttribute(key,value){this[key]=value}
}
const source=['beauty-services.js','landing.js'].map(file=>readFileSync('src/'+file,'utf8')).join('\n');
async function setup(lang,services,slots,ok=true,listings=[]){
 const elements={},get=id=>elements[id]??=new Element();
 get('kinds').children=Array.from({length:5},()=>new Element());
 const document={documentElement:{lang},getElementById:get,createElement:()=>new Element(),querySelectorAll:()=>[]};
 const fetch=async()=>({ok,json:async()=>({services,slots,listings,signedIn:false})});
 class Option{constructor(text,value){this.text=text;this.value=String(value)}}
 runInNewContext(source,{document,fetch,Option,URLSearchParams,window:{addEventListener(){}}});
 await new Promise(resolve=>setImmediate(resolve));
 return get;
}
const service={salon:1,serviceId:2,master:'Ani',staff_key:'ani',name:'Salon',service:'Manicure',price:5000,minutes:45};
for(const lang of ['ru','hy','en'])test('Landing filters and booking link '+lang,async()=>{
 const starts=Date.now()+3600000;
 const slot={starts,price:5000,id:7,minutes:45,serviceId:2};
 const get=await setup(lang,[service],[{...slot,starts:0},slot,{...slot,id:8,starts:starts+86400000}]);
 assert.equal(get('visitDay').options.length,2);
 assert.equal(get('choices').children.length,1);
 assert.equal(get('choices').children[0].href,'/?salon=1&master=ani&service=Manicure&opening=7');
 get('visitDay').value=get('visitDay').options[1].value;get('visitDay').onchange();
 assert.match(get('choices').children[0].href,/opening=8$/);
 get('kinds').children[1].onclick();assert.equal(get('menu').children.length,0);
 get('kinds').children[2].onclick();assert.equal(get('menu').children[0].href,'#book');
 assert.equal(get('people').children[0].href,'/discover?salon=1&master=ani');
});
test('No invented slots on missing inventory or network errors',async()=>{
 const get=await setup('ru',[service],[]);
 assert.equal(get('visitDay').disabled,true);assert.match(get('menu').children[0].href,/^\/discover/);
 assert.equal((await setup('ru',[],[],false))('retry').hidden,false);
});
import {yerevan} from '../src/yerevan.ts';
for(const lang of ['ru','hy','en'])test('Only native availability can be booked '+lang,async()=>{
 const listings=yerevan('neva_lang='+lang);
 const get=await setup(lang,[],[],true,listings);
 assert.ok(get('visitSalon').disabled&&get('visitDay').hidden);
 assert.equal(get('choices').children[0].href,'/discover');
 assert.equal(get('menu').children.length,10);
 get('menu').children.forEach((a,i)=>{
  assert.equal(a.href,'/discover?'+new URLSearchParams({listing:listings[i].id,q:listings[i].services[0].service}));
 });
 const mixed=await setup(lang,[service,{...service,serviceId:3}],[{starts:Date.now()+3600000,price:5000,id:7,minutes:45,serviceId:2}],true,listings);
 assert.equal(mixed('visitSalon').options.length,1);
 assert.equal(mixed('treatment').options.length,1);
 assert.match(mixed('choices').children[0].href,/opening=7$/);
});
