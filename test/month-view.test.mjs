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
