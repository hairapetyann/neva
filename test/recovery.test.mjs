import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { scryptSync } from 'node:crypto';
import { recover } from '../src/recovery.ts';

test('Mailed reset link changes credentials once and revokes existing sessions',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(readFileSync(new URL('../src/schema.sql',import.meta.url),'utf8'));
 db.prepare('INSERT INTO accounts VALUES(1,?,?,?)').run('client@example.test','old','old');
 db.prepare('INSERT INTO sessions VALUES(?,?,?)').run('previous',1,Date.now()+100000);
 delete process.env.GMAIL_ADDRESS;
 delete process.env.GMAIL_APP_PASSWORD;
 process.env.RESEND_API_KEY='test';
 process.env.MAIL_FROM='test@example.test';
 let mail;
 t.mock.method(globalThis,'fetch',async(url,options)=>{mail=JSON.parse(options.body);return new Response('{}')});
 const origin='https://neva.example';
 assert.equal((await recover(db,'/forgot',{email:'client@example.test'},origin))[0],200);
 const token=mail.text.split('#')[1];
 const input={token,password:'new-password-test'};
 assert.equal((await recover(db,'/reset',input,origin))[0],200);
 assert.equal((await recover(db,'/reset',input,origin))[0],400);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,0);
 const a=db.prepare('SELECT salt,hash FROM accounts').get();
 assert.equal(a.hash,scryptSync(input.password,a.salt,64).toString('hex'));
});
