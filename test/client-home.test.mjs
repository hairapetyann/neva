import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {localize} from '../src/locale.ts';
import {yerevan} from '../src/yerevan.ts';

const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
class Element {
 children=[];
 append(item){this.children.push(item)}
 replaceChildren(){this.children=[]}
 querySelector(){return input}
}
const input=new Element();
for(const lang of ['ru','hy','en'])test('Customer home directory, prices and suggestions '+lang,async()=>{
 const cookie='neva_lang='+lang;
 const page=localize(read('home.html'),cookie);
 if(lang!=='ru')assert.doesNotMatch(page,/[а-яё]/iu);
 const js=page.split('<script>')[1].split('</script>')[0];
 new Function(js);
 const nodes={}, cards=new Element();
 cards.children=Array.from({length:4},()=>new Element());
 const data={services:[],listings:yerevan(cookie)};
 const document={documentElement:{lang},getElementById:id=>nodes[id]??=new Element(),
  createElement:()=>new Element(),addEventListener(){}};
 const code=read('beauty-services.js')+'\n'+js.slice(0,js.indexOf('async function start'))+'\nexplore(cards)';
 await runInNewContext(code,{document,cards,fetch:async()=>({ok:true,json:async()=>data})});
 assert.equal(nodes.studios.children.length,6);
 assert.ok(cards.children.every(c=>c.children[0].textContent.endsWith('֏')));
 nodes.more.onclick();
 assert.equal(nodes.studios.children.length,data.listings.length);
 assert.ok(nodes.more.hidden);
 input.value=data.listings[0].name;
 input.oninput();
 assert.equal(nodes.matches.children[0].href,'/discover?listing=evn-0');
 input.value='';
 input.oninput();
 assert.equal(nodes.matches.children.length,0);
});
