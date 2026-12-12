import {gmailTransport,mailProvider} from './mail.ts';

if (mailProvider() !== 'gmail') {
 console.error('Заполните GMAIL_ADDRESS и GMAIL_APP_PASSWORD в .env');
 process.exitCode = 1;
} else {
 const transport = gmailTransport();
 try {
  await transport.verify();
  console.log('Gmail подтвердил вход по SMTP.');
 } catch (error) {
  console.error((error as {code?:string}).code === 'EAUTH'
   ? 'Gmail отклонил вход. Проверьте адрес и пароль приложения.'
   : 'Не удалось подключиться к smtp.gmail.com по порту 465.');
  process.exitCode = 1;
 } finally {
  transport.close();
 }
}
