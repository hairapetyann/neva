import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {localize} from '../src/locale.ts';
const source=readFileSync('src/account.html','utf8');
function element(){
 const node={focus(){this.focused=true},hasAttribute(k){return !!this[k]},toggleAttribute(k,v){this[k]=v},contains(x){return x===this},style:{},classList:{toggle(k,v){node[k]=v}},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},addEventListener(k,fn){this[k]=fn},querySelector(){return this}};
 return node;
}
function setup(lang,search=''){
 const html=localize(source,'neva_lang='+lang);
 const nodes={},get=id=>nodes[id]??=element();
 get('form').elements={password:element(),accountType:{value:'client'}};
 get('auth').showModal=()=>get('auth').open=true;
 get('auth').close=()=>get('auth').open=false;
 const context={document:{getElementById:get,querySelector:get,addEventListener(k,fn){get("doc")[k]=fn}},location:{search},URLSearchParams,navigator:{},matchMedia:()=>({matches:true}),fetch:()=>new Promise(()=>{})};
 runInNewContext(html.split('<script>')[1].split('</script>')[0],context);
 return get;
}
for(const lang of ['ru','hy','en'])test('Welcome page and account forms in '+lang,()=>{
 const get=setup(lang);
 assert.ok(!get('auth').open);
 get('join').onclick();
 assert.ok(get('auth').open);
 assert.equal(get('form').elements.accountType.value,'client');
 const before=get('hint').textContent;
 get('dismiss').onclick();
 assert.ok(!get('auth').open);
 get('partner').onclick();
 assert.equal(get('form').elements.accountType.value,'business');
 assert.notEqual(get('hint').textContent,before);
 get('mode').onclick();assert.equal(get('types').disabled,true);
 get('mode').onclick();assert.equal(get('types').disabled,false);
 get('form').elements.password.oninput({target:{value:'123456789012'}});
 assert.equal(get('meter').done,true);
 get('dismiss').onclick();get('signin').onclick();
 assert.equal(get('types').disabled,true);
 assert.ok(setup(lang,'?opening=12&service=1')('auth').open);
 assert.ok(setup(lang,'?login')('types').disabled);
 assert.ok(setup(lang,'?ref=invite')('auth').open);
});
test('Welcome photo and service links',()=>{
 assert.match(source,/src="\/welcome.webp"/);
 assert.equal(readFileSync('src/welcome.webp').toString('ascii',8,12),'WEBP');
 assert.equal(source.match(/href="\/discover\?q=/g).length,4);
 assert.doesNotMatch(source,/class="round"|id="(?:motion|prev|next)"|neva-beauty.webp/);
});
for(const lang of ['ru','hy','en'])test('Header destinations and mobile controls in '+lang,()=>{
 const html=localize(source,'neva_lang='+lang);
 const nav=html.match(/<nav class="links"[^>]*>(.*?)<\/nav>/)[1];
 const targets=[...nav.matchAll(/href="#(\w+)"/g)].map(x=>x[1]);
 assert.deepEqual(targets,['services','about','gallery','team','book']);
 const get=setup(lang),toggle=get('navToggle');
 for(const id of targets){
  assert.equal(html.split('id="'+id+'"').length,2);
  toggle.onclick();
  assert.equal(toggle['aria-expanded'],'true');
  get('topNav').click({target:{closest:()=>({hash:'#'+id})}});
  assert.equal(get(id).focused,true);
  assert.equal(toggle['aria-expanded'],'false');
 }
 toggle.onclick();get('doc').keydown({key:'Escape'});
 assert.equal(toggle.focused,true);assert.equal(toggle['aria-expanded'],'false');
 toggle.onclick();get('doc').click({target:{}});
 assert.equal(toggle['aria-expanded'],'false');
 toggle.onclick();get('partner').onclick();
 assert.equal(toggle['aria-expanded'],'false');
 assert.equal(get('form').elements.accountType.value,'business');
 get('dismiss').onclick();get('signin').onclick();
 assert.ok(get('auth').open&&get('types').disabled);
});
test('Header language control persists each locale and reloads',()=>{
 for(const lang of ['ru','en','hy']){
  let reloads=0,select;
  const document={documentElement:{lang},createElement(){return {...element(),options:[],add(o){this.options.push(o)}}},getElementById(){return {append(s){select=s}}}};
  function Option(text,value){return Object.assign(element(),{text,value})}
  runInNewContext(readFileSync('src/languages.js','utf8'),{document,Option,location:{reload(){reloads++}},matchMedia:()=>({matches:true})});
  assert.equal(select.value,lang);
  for(const option of select.options){
   select.value=option.value;
   select.onchange();
   assert.ok(document.cookie.startsWith('neva_lang='+option.value+';'));
  }
  assert.equal(reloads,3);
 }
});
