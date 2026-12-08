// Development helper: prints the current six-digit code for a demo staff TOTP
// secret, so a demo can run without an authenticator app. Local use only.
import { TOTP, Secret } from 'otpauth';

const seed = process.env.DEMO_STAFF_TOTP_SEED ?? '';
if (!/^[A-Z2-7]{32,64}$/.test(seed) || process.env.NODE_ENV === 'production') {
  console.error('Set DEMO_STAFF_TOTP_SEED (base32) to print a development staff code');
  process.exit(1);
}
const totp = new TOTP({ secret: Secret.fromBase32(seed) });
const remaining = 30 - (Math.floor(Date.now() / 1000) % 30);
console.log(`${totp.generate()}  (valid for about ${remaining} more seconds)`);
