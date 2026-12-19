// Phase I worker lifecycle, end to end: a synthetic professional registers and submits an
// application with real uploads (private storage and the virus scanner must be running); a staff
// member reviews and approves it in the console; the professional sets an area, charge and hours;
// a customer books them; the professional accepts on screen; the job is started with the code and
// completed; the customer pays cash on screen and the job closes. Synthetic files only (tuning and
// demo sets). Plumbing is used, which needs no physical check.
import {expect, test, type APIRequestContext} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {existsSync, readFileSync} from 'node:fs';
import {createConnection} from 'node:net';
import {execFileSync} from 'node:child_process';
import {randomBytes, randomUUID} from 'node:crypto';
import {API, apiCall, bookScheduled, cancelOpenBookings, customer} from './helpers';

const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';
const AUTH = API + '/api/v1/auth';
const ORIGIN = {Origin: 'http://127.0.0.1:3000'};
const reachable = (port: number) => new Promise<boolean>((resolve) => {
  const s = createConnection({host: '127.0.0.1', port}, () => { s.destroy(); resolve(true); });
  s.once('error', () => resolve(false));
});

async function post(request: APIRequestContext, path: string, data: unknown, method = 'POST') {
  return request.fetch(AUTH + path, {method, headers: {...ORIGIN, 'X-SkillSetu-Request': '1', 'Content-Type': 'application/json'}, data});
}

test('a professional applies, is approved by staff, takes a booking and is paid', async ({page, browser}) => {
  test.skip(!existsSync('.env'), 'needs the local demo staff seed');
  test.skip(!(await reachable(3310)) || !(await reachable(9100)), 'needs private storage (9100) and the virus scanner (3310)');
  test.setTimeout(240_000);
  const name = 'Synthetic Lifecycle ' + randomBytes(2).toString('hex');

  // 1. Register, verify both contacts (development mailbox) and sign in.
  const proContext = await browser.newContext({baseURL: test.info().project.use.baseURL});
  const pro = await proContext.newPage();
  await pro.goto('/en');
  const r = pro.request;
  const email = `lifecycle.${Date.now()}@skillsetu.local`, password = 'Synthetic-' + randomBytes(8).toString('hex');
  expect((await post(r, '/register', {email, phone: '+9197' + String(Date.now()).slice(-8), password, role: 'professional', displayName: name, consent: true})).status()).toBe(202);
  for (const purpose of ['email', 'phone']) {
    expect((await post(r, '/challenge', {email, purpose})).status()).toBe(202);
    const box = await (await r.get(`${AUTH}/market/dev/mailbox?email=${encodeURIComponent(email)}`, {headers: ORIGIN})).json();
    const code = box.messages.find((m: {channel: string}) => m.channel === purpose).code;
    expect((await post(r, '/verify', {email, purpose, password, code})).status()).toBe(204);
  }
  expect((await post(r, '/login', {email, password})).status()).toBe(204);

  // 2. Application with real uploads (scanned, encrypted) and submission.
  let app = await (await r.get(AUTH + '/onboarding', {headers: ORIGIN})).json();
  const profile = {city: 'Pune', area: 'Kothrud', radiusKm: 8, years: 6, languages: ['en', 'mr'], skills: ['tap-washer'], hours: [{day: 1, start: 540, end: 1080}]};
  expect((await post(r, '/onboarding/draft', {version: app.application.version, profile}, 'PATCH')).ok()).toBeTruthy();
  const idCard = readFileSync('services/ai/data/synthetic_ids/tune/000_clean.jpg');
  const clip = readFileSync('services/ai/data/synthetic_videos/demo/demo-001.mp4');
  const upload = async (bytes: Buffer, q: Record<string, string>) => {
    const id = randomUUID();
    const res = await r.fetch(`${AUTH}/onboarding/uploads/${id}?${new URLSearchParams({...q, redacted: 'yes'})}`, {method: 'POST', headers: {...ORIGIN, 'X-SkillSetu-Request': '1', 'Content-Type': 'application/octet-stream'}, data: bytes});
    expect(res.status(), JSON.stringify(q)).toBe(200);
    return id;
  };
  const files = [
    await upload(idCard, {kind: 'identity', mime: 'image/jpeg', idType: 'voter-id'}),
    await upload(idCard, {kind: 'photo', mime: 'image/jpeg'}),
    await upload(clip, {kind: 'video', mime: 'video/mp4', skill: 'tap-washer'}),
  ];
  app = await (await r.get(AUTH + '/onboarding', {headers: ORIGIN})).json();
  expect((await post(r, '/onboarding/submit', {version: app.application.version, evidence: files, consent: 'onboarding-v1'})).status()).toBe(201);
  const me = await (await r.get(AUTH + '/me', {headers: ORIGIN})).json();

  // 3. Staff approve it in the console.
  const staff = await (await browser.newContext({viewport: {width: 1366, height: 900}})).newPage();
  await staff.goto(STAFF_URL);
  let code = '';
  for (let i = 0; i < 3 && !code; i++) {
    const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/demo-staff-code.ps1'], {encoding: 'utf8'});
    const m = out.match(/^(\d{6})\s+\(valid for about (\d+)/m);
    if (m && Number(m[2]) >= 8) code = m[1]!;
    else await staff.waitForTimeout(9000);
  }
  await staff.getByLabel('Email address').fill('admin.demo@skillsetu.local');
  await staff.getByLabel('Password').fill('DemoAdminPass2026!');
  await staff.getByLabel('Authenticator code').fill(code);
  await staff.getByRole('button', {name: 'Sign in'}).click();
  await staff.getByRole('navigation', {name: 'Staff menu'}).getByRole('button', {name: 'Verification'}).click();
  await staff.locator('.admin-row', {hasText: name}).getByRole('button', {name: /Review/}).click();
  await expect(staff.getByRole('heading', {name: 'Physical verification'})).toBeVisible();
  await expect(staff.getByText('Not required for these trades')).toBeVisible();
  await staff.getByRole('button', {name: 'Start review'}).click();
  await expect(staff.getByRole('button', {name: 'Approve'})).toBeEnabled();
  await staff.getByLabel(/Reason \(required/).fill('Synthetic ID matches the profile; video shows safe washer replacement (E2E).');
  expect((await new AxeBuilder({page: staff}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  await staff.getByRole('button', {name: 'Approve'}).click();
  await expect(staff.getByText('Professional approved for the confirmed skills.')).toBeVisible();
  await staff.context().close();

  // 4. The professional sets an area, charge and hours.
  expect((await post(r, '/market/pro/profile', {locality: 'kothrud', radiusKm: 10, visitFeePaise: 19900, available: true, bio: 'Synthetic professional for an E2E test.'}, 'PATCH')).ok()).toBeTruthy();
  const hours = [0, 1, 2, 3, 4, 5, 6].map((day) => ({day, start: 480, end: 1200}));
  expect((await post(r, '/market/pro/availability', {hours, dailyCap: 5}, 'PATCH')).ok()).toBeTruthy();
  await pro.goto('/en/pro');
  await expect(pro.getByRole('heading', {level: 1})).toContainText('Good to see you');

  // 5. A customer books them; the professional accepts on screen.
  await customer(page, 'lifecycle', 'Lifecycle Customer');
  await cancelOpenBookings(page);
  const b = await bookScheduled(page, me.id, 'plumber', 'Kitchen tap drips all night (E2E lifecycle)', 'kothrud');
  await pro.goto('/en/pro/jobs');
  const job = pro.locator('.booking-card', {hasText: b.ref});
  await job.getByRole('button', {name: 'Accept'}).click();
  await expect(pro.getByText('Job accepted.')).toBeVisible();

  // 6. Start with the customer's code, complete, and the customer pays cash on screen.
  const startCode = (await apiCall(page, '/market/bookings')).json.bookings.find((x: {id: string}) => x.id === b.id).startCode;
  expect((await post(r, `/market/pro/bookings/${b.id}/start`, {code: startCode})).status()).toBe(200);
  expect((await post(r, `/market/pro/bookings/${b.id}/complete`, {})).status()).toBe(200);
  await page.goto('/en/bookings');
  const card = page.locator('.booking-card', {hasText: b.ref});
  await card.getByRole('button', {name: 'I paid cash'}).click();
  await expect(card.locator('.status-badge').first()).toHaveText('Closed');
  // The earnings ledger counts it as cash already with the professional.
  const payouts = await (await r.get(AUTH + '/market/pro/payouts', {headers: ORIGIN})).json();
  expect(payouts.cashPaise).toBeGreaterThan(0);
  await proContext.close();
});

