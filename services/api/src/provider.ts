import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
export interface Delivery {
  send(
    destination: string,
    channel: 'email' | 'phone',
    code: string,
  ): Promise<void>;
}
// The mailbox is ephemeral and private to the local API container user.
// The latest code per destination is also kept in memory so the local web app can
// show a clearly labelled development mailbox. Never enabled in production.
const latest = new Map<string, { channel: string; code: string; expiresAt: number }>();
export function peekLocalMailbox(destination: string) {
  const entry = latest.get(destination);
  return entry && entry.expiresAt > Date.now() ? entry : undefined;
}
export function localDelivery(): Delivery {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Local OTP delivery is disabled in production');
  return {
    async send(destination, channel, code) {
      latest.set(destination, { channel, code, expiresAt: Date.now() + 600000 });
      await mkdir('/tmp/skillsetu-otp', { recursive: true, mode: 0o700 });
      const file = join('/tmp/skillsetu-otp', randomUUID() + '.json');
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- UUID inside the private mailbox.
      await writeFile(
        file,
        JSON.stringify({
          destination,
          channel,
          code,
          expiresAt: Date.now() + 600000,
        }),
        { mode: 0o600, flag: 'wx' },
      );
      setTimeout(() => {
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Only the file created above is expired.
        void unlink(file).catch(() => undefined);
      }, 600000).unref();
    },
  };
}

export interface SmtpConfig {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  from: string;
}

/**
 * Email one-time codes through an SMTP server (OTP_PROVIDER=smtp).
 * Port 465 uses implicit TLS; other ports must upgrade with STARTTLS unless the
 * server is on loopback (a local test inbox). Nodemailer logging stays off so
 * codes and credentials never reach the logs.
 */
export function smtpDelivery(config: SmtpConfig): Delivery {
  const loopback = ['127.0.0.1', 'localhost', '::1'].includes(config.host);
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: config.port !== 465 && !loopback,
    auth: config.user ? { user: config.user, pass: config.pass ?? '' } : undefined,
    logger: false,
    debug: false,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  return {
    async send(destination, channel, code) {
      if (channel !== 'email') throw new Error('SMTP delivers email codes only');
      await transport.sendMail({
        from: config.from,
        to: destination,
        subject: 'Your SkillSetu verification code',
        text: [
          `Your SkillSetu verification code is ${code}.`,
          '',
          'It expires in 10 minutes. Never share this code with anyone, including people who say they are from SkillSetu.',
          'If you did not ask for it, you can ignore this email.',
        ].join('\n'),
      });
    },
  };
}

/** Email through one provider, phone through another (SMS needs a DLT-registered provider, so phone stays local). */
export function routedDelivery(email: Delivery, phone: Delivery): Delivery {
  return {
    send(destination, channel, code) {
      return (channel === 'email' ? email : phone).send(destination, channel, code);
    },
  };
}
