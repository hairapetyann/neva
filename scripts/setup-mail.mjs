import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { gmailTransport } from '../src/mail.ts';

export async function configure(address, secret) {
  const user = address.trim().toLowerCase();
  const password = secret.replace(/\s/g, '');
  if (!/^[a-z0-9.]+@gmail\.com$/.test(user) || !/^[a-zA-Z0-9]{16}$/.test(password)) {
    throw Error('Проверьте адрес Gmail и 16 символов пароля приложения.');
  }
  const transport = gmailTransport(user, password);
  try {
    await transport.verify();
  } finally {
    transport.close();
  }
  let prior = '';
  try {
    prior = await readFile('.env', 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const lines = prior.split(/\r?\n/).filter(line =>
    !/^\s*(?:export\s+)?GMAIL_(ADDRESS|APP_PASSWORD)\s*=/.test(line)
  );
  lines.push('GMAIL_ADDRESS=' + user, 'GMAIL_APP_PASSWORD=' + password, '');
  const temp = '.env.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, lines.join('\n'), { mode: 0o600, flag: 'wx' });
    await rename(temp, '.env');
  } finally {
    await rm(temp, { force: true });
  }
}

async function main() {
  if (!process.stdin.isTTY) throw Error('Запустите настройку в терминале.');
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    }
  });
  const prompt = createInterface({input:process.stdin, output, terminal:true, historySize:0});
  prompt.on('SIGINT', () => prompt.close());
  let user, password;
  try {
    user = await prompt.question('Адрес Gmail для Néva: ');
    process.stdout.write('Новый пароль приложения (ввод скрыт): ');
    muted = true;
    password = await prompt.question('');
  } finally {
    prompt.close();
    console.log();
  }
  await configure(user, password);
  console.log('Gmail подтвердил вход. Настройки сохранены в .env.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.code === 'EAUTH' ? 'Gmail отклонил адрес или пароль приложения.' :
      error.message.startsWith('Проверьте') ? error.message : 'Настройка не завершена. Проверьте доступ к SMTP и запись в папку проекта.');
    process.exitCode = 1;
  });
}
