import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

test('Account lifecycle with persistent SQLite storage', async t => {
  const data = await mkdtemp(join(tmpdir(), 'neva-auth-'));
  const origin = 'http://localhost:3000';
  let child;
  let address;
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  t.after(async () => { await stop(); await rm(data, { recursive: true, force: true }); });
  async function start() {
    child = fork(new URL('../fixtures/listen.mjs', import.meta.url), [], {
      env: { ...process.env, DATA_DIR: data, PORT: '0', APP_ORIGIN: origin },
      stdio: ['ignore', 'ignore', 'inherit', 'ipc']
    });
    const [port] = await Promise.race([
      once(child, 'message'),
      delay(5000, null, { ref: false }).then(() => { throw Error('Server startup timed out'); })
    ]);
    address = 'http://127.0.0.1:' + port;
  }
  const account = { email: 'client@example.test', password: 'example-password-long' };
  function post(path, body = account, cookie = '') {
    return fetch(address + path, { method: 'POST', headers: { origin, cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  const me = cookie => fetch(address + '/api/me', { headers: { cookie } });
  await start();
  assert.equal((await me('')).status, 401);
  const registration = await post('/register',{...account,accountType:'business'});
  assert.equal(registration.status, 201);
  const first = registration.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await (await me(first)).json(), { email: account.email, accountType:'business', roles: ['business'] });
  assert.equal((await post('/register')).status, 409);
  const details = { name: 'Néva Studio', address: 'Ереван' };
  const created = await post('/api/salons', details, first);
  assert.equal(created.status, 201);
  const salon = await created.json();
  const route = address + '/api/salons/' + salon.id;
  const other = await post('/register', { ...account, email: 'other@example.test', accountType:'business' });
  const stranger = other.headers.get('set-cookie').split(';')[0];
  const business = await (await me(stranger)).json();
  assert.equal(business.accountType,'business');
  assert.deepEqual(business.roles,['business']);
  assert.equal((await post('/register',{...account,email:'invalid@example.test',accountType:'admin'})).status,400);
  assert.deepEqual((await (await me(first)).json()).roles, ['business', 'owner']);
  assert.equal((await fetch(route, { headers: { cookie: stranger } })).status, 404);
  const edit = cookie => fetch(route, { method: 'PUT', headers: { origin, cookie }, body: JSON.stringify({ ...details, name: 'Updated' }) });
  assert.equal((await edit(stranger)).status, 404);
  assert.equal((await edit(first)).status, 200);
  const opening={salon:salon.id,master:'Анна',service:'Маникюр',price:5000,minutes:60,starts:Date.now()+86400000};
  const slot=await post('/api/openings',opening,first);
  assert.equal(slot.status,201);
  assert.equal((await post('/api/openings',opening,first)).status,409);
  const request={opening:(await slot.json()).id};
  assert.equal((await post('/api/visits',request,stranger)).status,403);
  const client=await post('/register',{...account,email:'personal@example.test',accountType:'client'});
  const personal=client.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/salons',details,personal)).status,403);
  const visit=await post('/api/visits',request,personal);
  assert.equal(visit.status,201);
  assert.equal((await post('/api/visits',request,personal)).status,409);
  const id=(await visit.json()).id;
  assert.equal((await post('/api/visits',{id,status:'declined'},first)).status,200);
  assert.equal((await post('/api/visits',request,personal)).status,409);
  assert.equal((await post('/reset',{token:'bad',password:'long-password-test'})).status,400);
  await stop();
  await start();
  const owned = await fetch(address + '/api/salons', { headers: { cookie: first } });
  assert.deepEqual((await owned.json()).salons, [{ ...salon, name: 'Updated' }]);
  assert.equal((await me(first)).status, 200);
  assert.equal((await post('/login', { ...account, password: 'wrong-password-long' })).status, 401);
  const login = await post('/login', account, first);
  assert.equal(login.status, 200);
  const second = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await me(first)).status, 401);
  assert.equal((await me(second)).status, 200);
  assert.equal((await post('/logout', {}, second)).status, 200);
  assert.equal((await me(second)).status, 401);
});
