import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
class Element {
 children=[];dataset={};attrs={};classList={add:key=>this.mark=key};
 append(node){this.children.push(node)}
 replaceChildren(){this.children=[]}
 get firstChild(){return this.children[0]}
 querySelectorAll(){return this.children.filter(c=>c.type==='button')}
 focus(){}
 setAttribute(k,v){this.attrs[k]=v}
}
const source=readFileSync('src/month-view.js','utf8');
for(const lang of ['ru','hy','en'])test('Month navigation and availability in '+lang,()=>{
 const draw=runInNewContext(source+';monthView',{document:{documentElement:{lang},createElement:()=>new Element()}});
 const root=new Element();
 let key;
 draw(root,'2024-02-29',d=>d==='2024-02-29',d=>key=d,null,true);
 const days=()=>root.children[1].querySelectorAll();
 assert.equal(days().length,29);
 assert.equal(root.children[1].children.indexOf(days()[0]),10);
 assert.equal(days()[28].mark,'openDay');
 assert.equal(days()[28].attrs['aria-pressed'],'true');
 days()[28].onclick();assert.equal(key,'2024-02-29');
 root.firstChild.children[2].onclick();assert.equal(days()[0].dataset.day,'2024-03-01');
 draw(root,'2023-12-01',()=>false,()=>{},null,true);
 root.firstChild.children[2].onclick();assert.equal(days()[0].dataset.day,'2024-01-01');
 draw(root,'2020-01-01',()=>false,()=>{});
 assert.ok(days().every(d=>d.disabled));
});

import {localize} from '../src/locale.ts';
for(const lang of ['hy','en','ru'])test('Booking panels preserve selected date and change calendar markers in '+lang,()=>{
 const html=localize(readFileSync('src/booking.html','utf8'),'neva_lang='+lang);
 const script=html.split('<script>')[1].split('</script>')[0];
 const elements={},get=id=>elements[id]??=Object.assign(new Element(),{value:'',elements:{salon:{}},parentElement:{}});
 const box=get('monthView');
 box.querySelector=()=>null;
 const ctx={document:{documentElement:{lang},getElementById:get,createElement:()=>new Element()},
  location:{search:'',hash:''},setInterval(){},URLSearchParams};
 const api=runInNewContext(source+'\n'+script.split('function reload(){')[0]+
  "\nvisits=[{mine:true,starts:Date.UTC(2026,11,14,12)}];el('day').value='2026-12-13';draw();({selectPanel,draw})",ctx);
 const days=()=>box.children[1].querySelectorAll();
 if(lang==='hy'){
  assert.equal(box.firstChild.children[1].textContent,'Դեկտեմբեր 2026');
  assert.equal(box.children[1].children[0].textContent,'Երկ');
  assert.equal(box.children[2].firstChild.textContent,'● Այցեր');
 }
 assert.equal(days()[13].mark,'openDay');
 api.selectPanel(true);api.draw();
 assert.equal(days()[13].mark,undefined);
 assert.equal(days()[12].attrs['aria-pressed'],'true');
 assert.equal(get('appointments').hidden,true);
 assert.equal(get('available').hidden,false);
 api.selectPanel(false);api.draw();
 assert.equal(get('day').value,'2026-12-13');
 assert.equal(get('available').hidden,true);
 assert.equal(get('appointments').hidden,false);
});
