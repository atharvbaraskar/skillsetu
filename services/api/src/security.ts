import {
  randomBytes,
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto';
import { argon2id, argon2Verify } from 'hash-wasm';
import { TOTP, Secret } from 'otpauth';
export const hashPassword = (password: string) =>
  argon2id({
    password,
    salt: randomBytes(16),
    parallelism: 1,
    iterations: 3,
    memorySize: 19456,
    hashLength: 32,
    outputType: 'encoded',
  });
export const verifyPassword = (password: string, hash: string) =>
  argon2Verify({ password, hash });
export const tokenHash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
export const tag = (key: Buffer, value: string) =>
  createHmac('sha256', key).update(value).digest('hex');
export function encryptSeed(seed: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([
    iv,
    cipher.update(seed, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
}
export function totpStep(ciphertext: string, key: Buffer, token: string) {
  const raw = Buffer.from(ciphertext, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  cipher.setAuthTag(raw.subarray(-16));
  const seed = Buffer.concat([
    cipher.update(raw.subarray(12, -16)),
    cipher.final(),
  ]).toString();
  const timestamp = Date.now();
  const delta = new TOTP({ secret: Secret.fromBase32(seed) }).validate({
    token,
    timestamp,
    window: 1,
  });
  return delta === null ? -1 : Math.floor(timestamp / 30000) + delta;
}
