import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {localize} from '../src/locale.ts';
const source=readFileSync('src/account.html','utf8');
function element(){
 const node={style:{},classList:{toggle(k,v){node[k]=v}},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},addEventListener(k,fn){this[k]=fn},querySelector(){return this}};
 return node;
}
function setup(lang,reduced){
 const html=localize(source,'neva_lang='+lang);
 const dots=[...html.matchAll(/aria-label="([^"]+)" aria-pressed="(?:true|false)"/g)].map(m=>Object.assign(element(),{'aria-label':m[1]}));
 const photos=dots.map(element),nodes={},get=id=>nodes[id]??=element();
 get('.story').querySelectorAll=s=>s==='.photo'?photos:dots;
 get('form').elements={password:element(),accountType:{value:'client'}};
 let tick=null;
 const context={document:{getElementById:get,querySelector:get,addEventListener(){}},location:{search:''},URLSearchParams,navigator:{},matchMedia:()=>({matches:reduced}),setTimeout:fn=>tick=fn,clearTimeout:()=>tick=null,fetch:()=>new Promise(()=>{})};
 runInNewContext(html.split('<script>')[1].split('</script>')[0],context);
 return {get,dots,photos,timer:()=>tick};
}
for(const lang of ['ru','hy','en'])test('Account interactions in '+lang,()=>{
 const {get,dots,photos,timer}=setup(lang,false);
 assert.equal(dots.length,4);
 timer()();assert.equal(photos[1].active,true);
 get('.panel').focusin();assert.equal(timer(),null);
 get('next').onclick();assert.equal(photos[2].active,true);
 get('prev').onclick();assert.equal(dots[1]['aria-pressed'],'true');
 get('motion').onclick();assert.ok(timer());
 const before=get('hint').textContent;
 get('form').elements.accountType.value='business';
 get('types').onchange();assert.notEqual(get('hint').textContent,before);
 get('mode').onclick();assert.equal(get('types').disabled,true);
 get('mode').onclick();assert.equal(get('types').disabled,false);
 get('form').elements.password.oninput({target:{value:'123456789012'}});
 assert.equal(get('meter').done,true);
 assert.equal(setup(lang,true).timer(),null);
});
