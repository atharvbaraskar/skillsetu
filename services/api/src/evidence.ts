import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { createConnection } from 'node:net';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';

export interface EvidenceStore {
  scan(bytes: Buffer): Promise<'clean' | 'infected'>;
  put(id: string, bytes: Buffer): Promise<void>;
  get(id: string): Promise<Buffer>;
}
export function seal(key: Buffer, id: string, bytes: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([
    nonce,
    cipher.update(bytes),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
export function unseal(key: Buffer, id: string, data: Buffer) {
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAAD(Buffer.from(id));
  decipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([
    decipher.update(data.subarray(12, -16)),
    decipher.final(),
  ]);
}
/** Where clamd listens. Compose reaches it as scanner:3310; an API run on the host uses the published 127.0.0.1 port. */
export type ScannerTarget = { host: string; port: number };
export function scan(bytes: Buffer, target: ScannerTarget = { host: 'scanner', port: 3310 }): Promise<'clean' | 'infected'> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(target);
    let reply = '';
    const timer = setTimeout(
      () => socket.destroy(new Error('scanner_timeout')),
      45000,
    );
    socket.once('connect', () => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write('zINSTREAM\0');
      socket.write(size);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
    });
    socket.on('data', (chunk) => {
      reply += chunk.toString('utf8');
      if (reply.length > 2048) {
        socket.destroy();
        return;
      }
      if (!reply.includes('\0')) return;
      if (reply === 'stream: OK\0') resolve('clean');
      else if (reply.endsWith(' FOUND\0')) resolve('infected');
      else reject(new Error('scan_unavailable'));
      socket.destroy();
    });
    socket.once('error', () => reject(new Error('scan_unavailable')));
    socket.once('close', () => {
      clearTimeout(timer);
      reject(new Error('scan_incomplete'));
    });
  });
}
export function evidenceStore(key: Buffer, password: string, endpoint = 'http://storage:9000', scanner: ScannerTarget = { host: 'scanner', port: 3310 }): EvidenceStore {
  const s3 = new S3Client({
    endpoint,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: 'skillsetu-evidence',
      secretAccessKey: password,
    },
    maxAttempts: 2,
  });
  const Bucket = 'skillsetu-v2-evidence';
  return {
    scan: (bytes: Buffer) => scan(bytes, scanner),
    async put(id, bytes) {
      await s3.send(
        new PutObjectCommand({
          Bucket,
          Key: id,
          Body: seal(key, id, bytes),
          ContentType: 'application/octet-stream',
        }),
      );
    },
    async get(id) {
      const result = await s3.send(new GetObjectCommand({ Bucket, Key: id }));
      if (!result.Body) throw Error('object_missing');
      return unseal(
        key,
        id,
        Buffer.from(await result.Body.transformToByteArray()),
      );
    },
  };
}
export function contentType(bytes: Buffer) {
  if (
    bytes.length >= 33 &&
    bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
    bytes.toString('ascii', 12, 16) === 'IHDR' &&
    bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND'
  )
    return 'image/png';
  if (
    bytes.length >= 16 &&
    bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) &&
    bytes.readUInt16BE(bytes.length - 2) === 0xffd9
  )
    return 'image/jpeg';
  if (
    bytes.length >= 16 &&
    bytes.toString('ascii', 0, 5) === '%PDF-' &&
    bytes.subarray(-1024).includes(Buffer.from('%%EOF'))
  )
    return 'application/pdf';
  if (
    bytes.length >= 24 &&
    bytes.toString('ascii', 4, 8) === 'ftyp' &&
    bytes.readUInt32BE(0) >= 16 &&
    bytes.readUInt32BE(0) <= bytes.length &&
    ['isom', 'iso2', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V '].includes(
      bytes.toString('ascii', 8, 12),
    )
  )
    return 'video/mp4';
  return null;
}
