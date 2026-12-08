import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
export interface Delivery {
  send(
    destination: string,
    channel: 'email' | 'phone',
    code: string,
  ): Promise<void>;
}
// The mailbox is ephemeral and private to the local API container user.
export function localDelivery(): Delivery {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Local OTP delivery is disabled in production');
  return {
    async send(destination, channel, code) {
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
