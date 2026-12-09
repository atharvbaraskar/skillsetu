import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chromium, expect } from '@playwright/test';

// Run only against the v2 loopback Compose stack and its private test mailbox.
const site = 'http://127.0.0.1:3000',
  api = 'http://127.0.0.1:4100/api/v1/auth';
const email = randomUUID() + '@example.invalid',
  password = randomBytes(32).toString('hex');
const phone =
  '+999' + randomBytes(4).readUInt32BE(0).toString().padStart(12, '0');
const json = async (path, body, expected) => {
  const result = await fetch(api + path, {
    method: 'POST',
    headers: {
      Origin: site,
      'X-SkillSetu-Request': '1',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  assert.equal(result.status, expected, path);
};
await json(
  '/register',
  {
    email,
    phone,
    password,
    role: 'professional',
    displayName: 'Synthetic onboarding check',
    consent: true,
  },
  202,
);
const mailbox = `const fs=require('node:fs'),dir='/tmp/skillsetu-otp';const to=process.argv[1];
for(const file of fs.readdirSync(dir)){const m=JSON.parse(fs.readFileSync(dir+'/'+file,'utf8'));if(m.destination===to && m.expiresAt>Date.now()){process.stdout.write(m.code);break;}}`;
for (const [purpose, to] of [
  ['email', email],
  ['phone', phone],
]) {
  await json('/challenge', { email, purpose }, 202);
  const code = execFileSync(
    'docker',
    [
      'compose',
      '-p',
      'skillsetu_v2',
      'exec',
      '-T',
      'api',
      'node',
      '-e',
      mailbox,
      to,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  await json('/verify', { email, purpose, password, code }, 204);
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(45000);
  // Review-2 account page: "Email address" and "Log in"; ?next= opens the application after sign-in.
  await page.goto(site + '/en/account?next=/en/professional/application');
  await page.getByLabel('Email address', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/en/professional/application');
  await page.getByLabel('City', { exact: true }).fill('Pune');
  await page.getByLabel('Service area', { exact: true }).fill('Model Colony');
  await page.getByLabel('Service radius (km)', { exact: true }).fill('8');
  await page.getByLabel('Years of experience').fill('2');
  await page.getByLabel('English', { exact: true }).check();
  const next = () =>
    page.getByRole('button', { name: 'Save and continue' }).click();
  await next();
  await page.getByLabel('Pipe repair · Pipe fitting').check();
  await page.getByLabel('Monday', { exact: true }).check();
  await next();
  await page.getByRole('checkbox', {name:/I removed all ID numbers/}).check();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhKkAAAAASUVORK5CYII=',
    'base64',
  );
  const put = async (label, file) => {
    const response = page.waitForResponse(
      (r) => r.url().includes('/uploads/') && r.request().method() === 'POST',
    );
    await page.getByLabel(label, { exact: true }).setInputFiles(file);
    assert.equal((await response).status(), 200, 'scanned upload');
    await expect(
      page.getByText('File saved privately.', { exact: true }),
    ).toBeVisible();
  };
  const image = { name: 'synthetic.png', mimeType: 'image/png', buffer: png };
  await put('Profile photo (JPEG or PNG)', image);
  await put('Masked identity document', image);
  await next();
  const movie = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d'),
      stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream, {
      mimeType: 'video/mp4;codecs=vp9',
    });
    const chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const stopped = new Promise((r) => {
      recorder.onstop = r;
    });
    recorder.start();
    for (const color of ['navy', 'orange', 'white']) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 64, 64);
      await new Promise((r) => setTimeout(r, 150));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  await put('Pipe fitting', {
    name: 'synthetic.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from(movie),
  });
  const retrieved = await page.evaluate(async (base) => {
    const state = await (
      await fetch(base + '/onboarding', { credentials: 'include' })
    ).json();
    const id = state.evidence.find((f) => f.kind === 'identity').id;
    const grant = await fetch(base + '/onboarding/evidence/' + id + '/link', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-SkillSetu-Request': '1',
      },
      body: '{}',
    });
    if (!grant.ok) throw Error('grant failed');
    const { path } = await grant.json();
    const response = await fetch(new URL(path, base), {
      credentials: 'include',
    });
    if (!response.ok) throw Error('download failed');
    return {
      id,
      bytes: Array.from(new Uint8Array(await response.arrayBuffer())),
    };
  }, api);
  assert.deepEqual(Buffer.from(retrieved.bytes), png);
  assert.equal(
    (await fetch('http://127.0.0.1:9100/skillsetu-v2-evidence/' + retrieved.id))
      .status,
    403,
  );
  await next();
  await page.getByRole('checkbox', {name:/I consent to private evidence processing/}).check();
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByText('Submitted', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Submitted', { exact: true })).toBeVisible();
  console.log(
    'Verified local professional session, saved profile, two documents, skill video and persistent submission.',
  );
} finally {
  await browser.close();
}
