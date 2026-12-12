import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import {mailProvider,sendRecoveryEmail} from '../src/mail.ts';

test('Gmail sends a reset email from the configured account over TLS',async t=>{
 process.env.GMAIL_ADDRESS='sender@example.test';
 process.env.GMAIL_APP_PASSWORD='abcd efgh ijkl mnop';
 assert.equal(mailProvider(), 'gmail');
 assert.equal(mailProvider({GMAIL_ADDRESS:'sender@example.test'}),null);
 let envelope;
 t.mock.method(nodemailer,'createTransport',options=>{
  assert.equal(options.host,'smtp.gmail.com');
  assert.equal(options.port,465);
  assert.equal(options.secure,true);
  assert.equal(options.auth.pass,'abcdefghijklmnop');
  return {async sendMail(message){envelope=message}};
 });
 const link='https://neva.example/recovery#test';
 await sendRecoveryEmail('client@example.test',link);
 assert.equal(envelope.from.address,process.env.GMAIL_ADDRESS);
 assert.equal(envelope.to.address,'client@example.test');
 assert.ok(envelope.text.includes(link));
 assert.equal(envelope.html.split('href="'+link+'"').length-1,2);
 assert.match(envelope.html,/Изменить пароль/);
 assert.match(envelope.html,/15 минут/);
});
