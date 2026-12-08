import assert from 'node:assert/strict';
import { createServer, type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { routedDelivery, smtpDelivery, type Delivery } from '../src/provider.ts';

// Minimal loopback SMTP server: records one message, advertises no STARTTLS or AUTH.
function fakeSmtp() {
  const received: { from: string; to: string; data: string }[] = [];
  const server = createServer((socket) => {
    let mail = { from: '', to: '', data: '' };
    let inData = false;
    let buffer = '';
    socket.write('220 fake.local ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (inData) {
        const end = buffer.indexOf('\r\n.\r\n');
        if (end === -1) return;
        mail.data = buffer.slice(0, end);
        buffer = buffer.slice(end + 5);
        inData = false;
        received.push(mail);
        mail = { from: '', to: '', data: '' };
        socket.write('250 queued\r\n');
      }
      let line: number;
      while (!inData && (line = buffer.indexOf('\r\n')) !== -1) {
        const command = buffer.slice(0, line);
        buffer = buffer.slice(line + 2);
        const verb = command.slice(0, 4).toUpperCase();
        if (verb === 'EHLO' || verb === 'HELO') socket.write('250-fake.local\r\n250 8BITMIME\r\n');
        else if (verb === 'MAIL') {
          mail.from = command;
          socket.write('250 ok\r\n');
        } else if (verb === 'RCPT') {
          mail.to = command;
          socket.write('250 ok\r\n');
        } else if (verb === 'DATA') {
          inData = true;
          socket.write('354 go ahead\r\n');
        }
        else if (verb === 'QUIT') socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  return { server, received };
}

test('SMTP adapter emails the code to the account address and never puts it in the subject', async () => {
  const { server, received } = fakeSmtp();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = (server.address() as AddressInfo).port;
    const delivery = smtpDelivery({ host: '127.0.0.1', port, from: 'SkillSetu <no-reply@skillsetu.test>' });
    await delivery.send('customer@example.test', 'email', '482913');
    assert.equal(received.length, 1);
    assert.match(received[0]!.to, /customer@example\.test/);
    assert.match(received[0]!.from, /no-reply@skillsetu\.test/);
    assert.match(received[0]!.data, /verification code is 482913/);
    const subject = received[0]!.data.split('\r\n').find((l) => l.startsWith('Subject:')) ?? '';
    assert.equal(subject.includes('482913'), false);
    await assert.rejects(delivery.send('+919800000000', 'phone', '111111'), /email codes only/);
  } finally {
    server.close();
  }
});

test('routed delivery sends email codes to SMTP and phone codes to the local mailbox', async () => {
  const sent: string[] = [];
  const fake = (name: string): Delivery => ({ send: async (_d, channel) => void sent.push(name + ':' + channel) });
  const delivery = routedDelivery(fake('smtp'), fake('local'));
  await delivery.send('a@example.test', 'email', '000000');
  await delivery.send('+919800000000', 'phone', '000000');
  assert.deepEqual(sent, ['smtp:email', 'local:phone']);
});
