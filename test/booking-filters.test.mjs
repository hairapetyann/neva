import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {localize} from '../src/locale.ts';

class Element{
 children=[];dataset={};value='';elements={salon:{}};parentElement={};
 constructor(tag){this.tag=tag}
 append(node){this.children.push(node)}
 replaceChildren(...items){this.children=items}
 get firstElementChild(){return this.children[0]}
 setAttribute(){}
 scrollIntoView(){}
}
const page=readFileSync('src/booking.html','utf8');
function mount(lang){
 const nodes={},get=id=>nodes[id]??=new Element(id);
 get('visitTabs').append(new Element('button'));
 const location={hash:'',search:'',assign(url){this.url=url}};
 const script=localize(page,'neva_lang='+lang).split('<script>')[1].split('function reload(){')[0];
 const api=runInNewContext(script+`
 ({render,selectPanel,syncFilters,confirmCancellation,
 set(v,o){visits=v;openings=o},
 save(item){directory.favorites=[item];favorites()}})`,{
 document:{getElementById:get,createElement:tag=>new Element(tag)},location,URLSearchParams,
 Option:class{constructor(text,value){this.value=value;this.text=text}},setInterval(){},monthView(){}});
 return {...api,get,location};
}
for(const lang of ['hy','ru','en'])test('No dead filters, scoped salon choices and useful empty actions: '+lang,()=>{
 const ui=mount(lang),get=ui.get;
 const a={salon:1,name:'A',master:'Ani',starts:Date.now()+3600000,mine:true};
 const b={...a,salon:2,name:'B',master:'Eva'};
 ui.set([], [a,b]);
 get('day').value='2025-01-01';
 ui.render();
 assert.equal(get('filters').hidden,true);
 const choices=get('visits').children[0].children.at(-1).children;
 assert.equal(choices.length,1);
 assert.equal(choices[0].href,'/discover');
 ui.selectPanel(true);ui.syncFilters();
 assert.deepEqual(Array.from(get('branch').children,o=>o.value),['','1','2']);
 ui.syncFilters('2','Ani');
 assert.deepEqual(Array.from(get('staff').children,o=>o.value),['','Eva']);
 assert.equal(get('staff').value,'');
 ui.selectPanel(false);ui.set([a], [b]);ui.syncFilters();
 assert.equal(get('branch').value,'');
 assert.equal(get('branch').children.length,2);
 ui.selectPanel(true);ui.set([], [{...b,starts:Date.now()-1000}]);ui.render();
 assert.equal(get('filters').hidden,true);
 assert.equal(get('slotFilters').hidden,true);
 ui.save({id:2,name:'B',address:'Yerevan'});
 get('saved').children[0].children.at(-1).onclick();
 assert.equal(ui.location.url,'/discover?salon=2');
});
for(const lang of ['ru','hy','en'])test('Cancellation requires explicit approval and warns about transfers '+lang,async()=>{
 const ui=mount(lang),box=ui.get('cancelBox');
 box.showModal=()=>{};
 ui.set([{id:1,name:'Iris',service:'Cut',master:'Anna',starts:Date.now()+3600000},{id:2,original:1,status:'pending'}],[]);
 const first=ui.confirmCancellation(1,'Cancel');
 assert.match(ui.get('cancelText').textContent,/Iris/);
 assert.notEqual(ui.get('cancelTitle').textContent,'Cancel?');
 box.returnValue='yes';box.onclose();assert.equal(await first,true);
 const second=ui.confirmCancellation(1,'Cancel');
 box.onclose();assert.equal(await second,false);
 assert.equal(ui.confirmCancellation(999,'Cancel'),false);
});
