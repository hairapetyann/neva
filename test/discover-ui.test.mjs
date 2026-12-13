import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {localize} from '../src/locale.ts';
import {yerevan} from '../src/yerevan.ts';
const src=name=>readFileSync('src/'+name,'utf8');
class Element {
 children=[];attrs={};dataset={};value='';classList={add(){}};
 constructor(tag){this.tag=tag}
 set textContent(v){this.text=String(v)}
 get textContent(){return (this.text||'')+this.children.map(x=>x.textContent).join('')}
 append(x){this.children.push(x)}
 replaceChildren(){this.children=[]}
 setAttribute(k,v){this.attrs[k]=v}
 getAttribute(k){return this.attrs[k]}
 querySelector(key){return key==='summary'?(this.summary??=new Element('summary')):null}
 showModal(){this.open=true}
 close(){this.open=false}
 focus(){}
}
for(const lang of ['ru','en','hy'])test('Catalogue cards, internal navigation, dates and filters in '+lang,async()=>{
 const cookie='neva_lang='+lang,html=localize(src('discover.html'),cookie);
 const nodes={},get=id=>nodes[id]??=new Element(id);
 const document={documentElement:{lang},getElementById:get,createElement:tag=>new Element(tag),querySelector:get};
 const listings=yerevan(cookie);
 const context={document,URLSearchParams,location:{search:'?listing=evn-0'},history:{replaceState(){}},matchMedia:()=>({matches:lang==='hy'}),navigator:{},window:{addEventListener(){}},
 fetch:async()=>({ok:true,json:async()=>({listings,services:[],slots:[],signedIn:true})})};
 const js=html.split('<script>')[1].split('</script>')[0];
 await runInNewContext(src('beauty-services.js')+'\n'+src('month-view.js')+'\n'+js+'\nload()',context);
 const card=()=>get('results').children.find(n=>n.tag==='article').children[0];
 assert.equal(card().children[1].children.length,2);
 assert.equal(get('menu').open,true);
 assert.equal(get('menuBody').children[1].children.length,listings[0].services.length);
 const actions=get('menuBody').children.at(-1).children;
 assert.deepEqual(actions.map(a=>a.href),['/discover']);
 get('closeMenu').onclick();
 assert.equal(get('menu').open,false);
 get('categories').children[1].onclick();
 const q=get('query').value;
 assert.ok(q&&card().children[1].children.length);
 const day=get('monthView').children[1].children.find(b=>b.dataset.day&&!b.disabled);
 day.onclick();
 assert.equal(get('results').children[0].className,'empty');
 get('results').children[0].children.at(-1).onclick();
 assert.equal(get('query').value,q);
 assert.equal(get('day').value,'');
 get('filters').onreset({preventDefault(){}});
 assert.equal(get('results').children.filter(x=>x.tag==='article').length,listings.length);
 const service={employee:7,score:4.5,serviceId:2,service:'Cut',salon:5,staff_key:'anna',name:'Studio',master:'Anna',address:'Yerevan',price:4000,minutes:30};
 const slot={serviceId:2,starts:Date.now()+3600000,price:4000,minutes:30,id:92};
 context.fetch=async()=>({ok:true,json:async()=>({listings,services:[service],slots:[slot],signedIn:true})});
 get('free').checked=true;
 await runInNewContext('load()',context);
 assert.equal(get('results').children.length,1);
 const link=get('results').children[0].children.at(-1).children.at(-1);
 assert.equal(link.href,'/booking?salon=5&master=anna&service=Cut&opening=92');
 runInNewContext('openMenu({...listings[0],offers:listings[0].services})',context);
 assert.equal(get('menuBody').children.at(-1).children[0].href,'/discover?free=1');
 get('query').value='anna studio';
 get('duration').value='29';get('filters').oninput();
 assert.equal(get('results').children[0].className,'empty');
 get('duration').value='30';get('rating').value='5';get('filters').oninput();
 assert.equal(get('results').children[0].className,'empty');
 get('rating').value='4.5';get('filters').oninput();
 assert.equal(get('results').children[0].children.at(-1).children[2].children[0].href,'/salon?id=5&master=7');
 get('limit').value='3000';
 get('filters').oninput();
 assert.equal(get('results').children[0].className,'empty');
});
