import { z } from 'zod';
import { Secret } from 'otpauth';
import { database, transaction } from './database.ts';
import { encryptSeed, hashPassword } from './security.ts';
const env = z
  .object({
    STAFF_EMAIL: z.email().max(254),
    STAFF_PASSWORD: z.string().min(16).max(128),
    STAFF_TOTP_SEED: z.string().regex(/^[A-Z2-7]{32,64}$/),
    STAFF_ROLE: z.enum(['super_admin', 'verifier', 'finance', 'support']),
    AUTH_KEY: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .safeParse(process.env);
if (!env.success) {
  console.error(
    'Staff provisioning requires email, role, password, TOTP seed and encryption key',
  );
  process.exit(1);
}
const pool = database();
try {
  const c = env.data;
  const seed = Secret.fromBase32(c.STAFF_TOTP_SEED).base32;
  await transaction(pool, async (db) => {
    const {
      rows: [a],
    } = await db.query(
      'INSERT INTO accounts(email,display_name,password_hash,role,totp_cipher) VALUES($1,$2,$3,$4,$5) RETURNING id',
      [
        c.STAFF_EMAIL.toLowerCase(),
        'Staff',
        await hashPassword(c.STAFF_PASSWORD),
        c.STAFF_ROLE,
        encryptSeed(seed, Buffer.from(c.AUTH_KEY, 'hex')),
      ],
    );
    await db.query(
      "INSERT INTO auth_audit(account_id,event) VALUES($1,'staff_provisioned')",
      [a.id],
    );
  });
  console.log('Staff account created');
} catch {
  console.error('Staff provisioning failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
