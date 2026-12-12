// Uses the runner's Chrome installation, an isolated database and synthetic accounts.
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const dir=mkdtempSync(join(tmpdir(),'neva-chrome-'));
const base='http://127.0.0.1:34193';
Object.assign(process.env,{PORT:'34193',APP_ORIGIN:base,DATA_DIR:dir,GMAIL_ADDRESS:'',GMAIL_APP_PASSWORD:'',RESEND_API_KEY:'',PUSH_CONTACT:''});
const {server}=await import('../src/server.ts');
if(!server.listening)await once(server,'listening');
const db=new DatabaseSync(join(dir,'neva.sqlite'));
let browser;
try{
 browser=await chromium.launch({channel:'chrome'});
 const errors=[];
 for(const width of [360,1280]){
  const owner=width*10;
  const start=Date.now()+36*3600000;
  const name='Studio '+width;
  db.prepare("INSERT INTO accounts VALUES(?,?,'a','b')").run(owner,'owner'+width+'@example.test');
  db.prepare("INSERT INTO salons VALUES(?,?,?,'Yerevan')").run(owner,owner,name);
  db.exec(`INSERT INTO showcases VALUES(${owner},'Test',1);
   INSERT INTO employees VALUES(${owner},${owner},'anna','Anna','Hair');
   INSERT INTO services VALUES(${owner},${owner},'Стрижка',5000,30,0);
   INSERT INTO openings VALUES(${owner},${owner},'Стрижка','anna',${start},${start+1800000},5000);
   INSERT INTO discounts(salon,code,threshold,percent,created) VALUES(${owner},'TEST',0,10,0);`);
  const page=await browser.newPage({viewport:{width,height:850}});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),page.url()+' overflows '+width);
  await page.goto(base+'/discover');
  await page.locator('.slot').first().waitFor();
  await page.fill('#query',name);
  await fit();
  await page.locator('.slot').first().click();
  await page.locator('#mode').click();
  await page.check('[value=client]');
  await page.fill('[name=email]','client'+width+'@example.test');
  await page.fill('[name=password]','example-test-password');
  await fit();
  await page.click('#submit');
  await page.locator('#chosen button').first().click();
  await page.fill('#promo','TEST');
  await page.click('#applyCode');
  await page.locator('#total').filter({hasText:'4500'}).waitFor();
  await page.click('#reserve');
  await page.locator('#visits [data-status=pending]').waitFor();
  await fit();
  db.prepare("UPDATE visits SET status='confirmed' WHERE opening=?").run(owner);
  await page.reload();
  await page.locator('#visits [data-status=confirmed]').waitFor();
  await page.getByRole('button',{name:'Отменить запись'}).click();
  await page.locator('#visits [data-status=confirmed]').waitFor({state:'detached'});
  await page.click('[data-scope=history]');
  await page.locator('#visits [data-status=cancelled]').waitFor();
  await page.goto(base+'/profile');
  await page.locator('#profile').waitFor();
  await fit();
  await page.close();
  console.log('Booking journey OK at',width);
 }
 assert.deepEqual(errors,[]);
}finally{
 await browser?.close();
 db.close();
 await new Promise(resolve=>server.close(resolve));
 try{rmSync(dir,{recursive:true,force:true})}catch{}
}
