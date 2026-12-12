import nodemailer from 'nodemailer';

export function mailProvider(env = process.env) {
 if (env.GMAIL_ADDRESS || env.GMAIL_APP_PASSWORD) {
  return env.GMAIL_ADDRESS && env.GMAIL_APP_PASSWORD ? 'gmail' : null;
 }
 return env.RESEND_API_KEY && env.MAIL_FROM ? 'resend' : null;
}

export function gmailTransport(user = process.env.GMAIL_ADDRESS!.trim(), password = process.env.GMAIL_APP_PASSWORD!) {
  return nodemailer.createTransport({
   host: 'smtp.gmail.com', port: 465, secure: true,
   auth: {user, pass: password.replace(/\s/g,'')},
   connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
  });
}

export async function sendRecoveryEmail(to: string, link: string) {
 const subject = 'Néva · Восстановление пароля';
 const text = 'Чтобы изменить пароль, откройте ссылку в течение 15 минут:\n' + link;
 const provider = mailProvider();
 if (provider === 'gmail') {
  const user = process.env.GMAIL_ADDRESS!.trim();
  const transport = gmailTransport();
  await transport.sendMail({from:{name:'Néva',address:user},to:{name:'',address:to},subject,text});
  return;
 }
 if (provider !== 'resend') throw Error('Mail configuration missing');
 const response = await fetch('https://api.resend.com/emails',{
  method:'POST',signal:AbortSignal.timeout(10000),
  headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({from:process.env.MAIL_FROM,to:[to],subject,text})
 });
 if(!response.ok)throw Error('Mail delivery failed');
}
