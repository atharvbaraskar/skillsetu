// Sends one test email through the API's own SMTP delivery (services/api/src/provider.ts).
// Run through scripts/check-smtp.ps1, which reads SMTP_* from .env. Never prints the password.
import { smtpDelivery } from '../services/api/src/provider.ts';

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, CHECK_TO } = process.env;
if (!SMTP_HOST || !MAIL_FROM || !CHECK_TO) {
  console.error('Missing SMTP_HOST, MAIL_FROM or the -To address.');
  process.exit(2);
}
const started = Date.now();
try {
  await smtpDelivery({ host: SMTP_HOST, port: Number(SMTP_PORT || 587), user: SMTP_USER || undefined, pass: SMTP_PASS || undefined, from: MAIL_FROM })
    .send(CHECK_TO, 'email', '000000');
  console.log(`SMTP OK: sent a test code email (code 000000) to ${CHECK_TO} via ${SMTP_HOST}:${SMTP_PORT || 587} in ${Date.now() - started} ms.`);
} catch (error) {
  // Error codes and server replies only; nodemailer never includes the password in them.
  console.error(`SMTP FAILED after ${Date.now() - started} ms: ${error?.code ?? ''} ${error?.responseCode ?? ''} ${String(error?.message ?? error).slice(0, 200)}`);
  process.exit(1);
}
