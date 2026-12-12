import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import nodemailer from 'nodemailer';
import {configure} from '../scripts/setup-mail.mjs';

test('SMTP setup preserves settings and only saves verified credentials',async t=>{
 const cwd=process.cwd();
 const dir=await mkdtemp(join(tmpdir(),'neva-setup-'));
 process.chdir(dir);
 t.after(async()=>{process.chdir(cwd);await rm(dir,{recursive:true,force:true})});
 const previous='APP_ORIGIN=http://localhost:3010\nGMAIL_ADDRESS=old@gmail.com\n';
 await writeFile('.env',previous);
 let accept=false;
 t.mock.method(nodemailer,'createTransport',()=>({
  async verify(){if(!accept)throw Error('rejected')},close(){}
 }));
 const setup=()=>configure('example@gmail.com','abcd efgh ijkl mnop');
 await assert.rejects(setup);
 assert.equal(await readFile('.env','utf8'),previous);
 accept=true;
 await setup();
 const updated=await readFile('.env','utf8');
 assert.match(updated,/APP_ORIGIN=http:\/\/localhost:3010/);
 assert.match(updated,/GMAIL_APP_PASSWORD=abcdefghijklmnop/);
 assert.doesNotMatch(updated,/old@gmail/);
});
