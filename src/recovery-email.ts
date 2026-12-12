export function recoveryEmail(link: string) {
  const url = new URL(link);
  if (!['http:', 'https:'].includes(url.protocol)) throw Error('Invalid recovery URL');
  const href = url.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  const subject = 'Néva · Восстановление пароля';
  const text = 'Ссылка для смены пароля действует 15 минут и только один раз. Если вы не запрашивали смену пароля, проигнорируйте письмо.\n' + link;
  const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${subject}</title>
  <style>
    @media only screen and (max-width:480px) {
      .outside {padding:16px 8px!important}
      .inside {padding:28px 22px!important}
      h1 {font-size:28px!important;line-height:34px!important}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f9eff1;font-family:Arial,Helvetica,sans-serif;color:#251d21">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Одноразовая ссылка для смены пароля действует 15 минут.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f9eff1">
<tr><td class="outside" align="center" style="padding:40px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#fffdfc" style="max-width:532px;border-radius:26px;border:1px solid #eedde2">
<tr><td align="center" style="padding:36px 16px;border-radius:25px 25px 0 0;background-color:#f3c5ce;background-image:radial-gradient(circle at 78% 120%,#fff4ec 0%,#fac8d3 35%,transparent 60%),linear-gradient(115deg,#e6a4b0,#fbe1db);font:normal 52px/58px Georgia,serif;letter-spacing:-3px;color:#302127">Néva</td></tr>
<tr><td align="left" class="inside" style="padding:36px 40px 32px">
  <h1 style="margin:0 0 14px;font:normal 34px/40px Georgia,serif;letter-spacing:-1px;color:#251d21">Восстановление пароля</h1>
  <p style="margin:0 0 24px;font:16px/25px Arial,sans-serif;color:#58484f">Чтобы задать новый пароль для аккаунта Néva, нажмите кнопку. Ссылка действует <strong>15 минут</strong> и только один раз.</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr><td align="center" bgcolor="#231f21" style="border-radius:32px;mso-padding-alt:17px 20px">
      <a href="${href}" style="display:block;padding:17px 20px;color:#ffffff;text-decoration:none;font:bold 16px/20px Arial,sans-serif">Изменить пароль</a>
    </td></tr>
  </table>
  <p style="margin:26px 0 6px;color:#65545b;font:14px/21px Arial,sans-serif">Если кнопка не открывается, скопируйте ссылку в браузер.</p>
  <a href="${href}" style="display:block;word-break:break-all;overflow-wrap:anywhere;color:#88445c;font:13px/19px Arial,sans-serif">${href}</a>
  <p style="margin:26px 0 0;padding-top:20px;border-top:1px solid #eddee2;color:#66565c;font:14px/21px Arial,sans-serif">Не запрашивали смену пароля? Просто проигнорируйте письмо. Ваш пароль останется прежним.</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
  return {subject, text, html};
}
