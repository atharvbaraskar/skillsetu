import {expect, type Page} from '@playwright/test';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

/** API origin the web app talks to in the local stack. */
export const API = process.env.E2E_API_ORIGIN ?? 'http://127.0.0.1:4100';

// Registers a throwaway customer on the reserved local domain. Needs DEV_MAILBOX=on and OTP_PROVIDER=local-mailbox.
export async function register(page: Page, name = 'E2E Customer') {
  const stamp = Date.now().toString(36) + Math.floor(Math.random() * 1e4);
  const email = `e2e.${stamp}@skillsetu.local`;
  const phone = '9' + String(Math.floor(1e8 + Math.random() * 9e8));
  await page.goto('/en/account?mode=register');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByLabel('Password').fill('E2eCustomerPass1!');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', {name: 'Create account'}).click();
  return email;
}

/** Registers a customer and completes both code steps using the local dev mailbox. */
export async function signUpCustomer(page: Page, name = 'E2E Customer') {
  const email = await register(page, name);
  const box = page.getByRole('note', {name: 'Development mailbox'});
  await expect(box).toContainText('Email code');
  const emailCode = (await box.locator('strong').textContent())!.trim();
  await box.getByRole('button', {name: 'Fill code'}).click();
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page.getByText('Email verified. Now enter the code sent to your phone.')).toBeVisible();
  await expect(box).toContainText('Phone (SMS) code');
  // Wait for the mailbox to show the new phone code, not the email code it showed before.
  await expect(box.locator('strong')).not.toHaveText(emailCode);
  await box.getByRole('button', {name: 'Fill code'}).click();
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page).toHaveURL(/\/en\/find$/);
  return email;
}

/** Calls the API from inside the page, the way the web app does (cookie, origin and CSRF header). */
export async function apiCall(page: Page, path: string, body?: unknown) {
  // The API allows 120 requests a minute per IP and 32 sign-ins per 15 minutes. A whole
  // suite from one machine can reach that; a 429 means "wait", never "signed out".
  for (let attempt = 0; ; attempt++) {
    const r = await rawCall(page, path, body);
    if (r.status !== 429 || attempt >= 4) return r;
    await page.waitForTimeout(20000);
  }
}
async function rawCall(page: Page, path: string, body?: unknown) {
  return page.evaluate(
    async ({url, body}) => {
      const r = await fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'include',
        headers: body === undefined ? {} : {'Content-Type': 'application/json', 'X-SkillSetu-Request': '1'},
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return {status: r.status, json: await r.json().catch(() => null)};
    },
    {url: API + '/api/v1/auth' + path, body},
  );
}

// Throwaway customers are cached per machine so repeated runs sign in instead of
// registering again (the API allows 8 registrations per IP every 15 minutes).
// The file lives in git-ignored node_modules/.cache (Playwright wipes test-results) and
// holds only the e-mail addresses of local test accounts on the reserved skillsetu.local domain.
const CACHE = 'node_modules/.cache/skillsetu-e2e';
const ACCOUNTS = CACHE + '/customers.json';
const PASSWORD = 'E2eCustomerPass1!';

// Session cookies are reused while valid (8 hours) because the API allows only
// 32 sign-ins per IP every 15 minutes. Files are local-only, in the git-ignored cache.
const statePath = (key: string) => `${CACHE}/${key.replace(/[^a-z0-9.-]/gi, '_')}.state.json`;
async function reuseSession(page: Page, key: string) {
  const path = statePath(key);
  if (!existsSync(path)) return false;
  await page.context().addCookies(JSON.parse(readFileSync(path, 'utf8')).cookies);
  await page.goto('/en');
  return (await apiCall(page, '/me')).status === 200;
}
async function saveSession(page: Page, key: string) {
  mkdirSync(CACHE, {recursive: true});
  writeFileSync(statePath(key), JSON.stringify(await page.context().storageState()));
}

/** Signs in as a named throwaway customer, registering it once if needed. */
export async function customer(page: Page, key: string, name = 'E2E Customer') {
  const saved: Record<string, string> = existsSync(ACCOUNTS) ? JSON.parse(readFileSync(ACCOUNTS, 'utf8')) : {};
  const email = new Map(Object.entries(saved)).get(key);
  if (email) {
    let ok = await reuseSession(page, 'customer-' + key);
    if (!ok) {
      await page.goto('/en');
      ok = (await apiCall(page, '/login', {email, password: PASSWORD})).status === 204;
      if (ok) await saveSession(page, 'customer-' + key);
    }
    if (ok) {
      // Restore the expected display name in case an earlier run renamed it.
      await page.evaluate(
        async ({url, name}) => {
          await fetch(url, {method: 'PATCH', credentials: 'include', headers: {'Content-Type': 'application/json', 'X-SkillSetu-Request': '1'}, body: JSON.stringify({displayName: name})});
        },
        {url: API + '/api/v1/auth/me', name},
      );
      await page.goto('/en/find');
      // The app retries /me for up to ~9 s after a rate limit, so allow for that.
      await expect(page.locator('.user-name')).toHaveText(name.split(' ')[0]!, {timeout: 15000});
      return email;
    }
  }
  const fresh = await signUpCustomer(page, name);
  mkdirSync(CACHE, {recursive: true});
  writeFileSync(ACCOUNTS, JSON.stringify({...saved, [key]: fresh}));
  await saveSession(page, 'customer-' + key);
  return fresh;
}

/** Removes every saved address of the signed-in customer so a test starts clean. */
export async function clearAddresses(page: Page) {
  const list = await apiCall(page, '/market/addresses');
  for (const a of (list.json?.addresses ?? []) as {id: string}[]) await apiCall(page, `/market/addresses/${a.id}/remove`, {});
}

/** Signs in with a documented local demo account (docs/DEMO_SCRIPT.md). */
export async function demoLogin(page: Page, email: string, password: string) {
  if (await reuseSession(page, 'demo-' + email)) return;
  await page.goto('/en');
  const r = await apiCall(page, '/login', {email, password});
  expect(r.status).toBe(204);
  await saveSession(page, 'demo-' + email);
}

/** Books a professional in one of their free one-hour windows, retrying if another test took it first. */
export async function bookScheduled(page: Page, professional: string, trade: string, problem: string, locality = 'kothrud') {
  for (let attempt = 0; attempt < 6; attempt++) {
    const slots = await apiCall(page, `/market/slots?trade=${trade}&locality=${locality}&professional=${professional}`);
    const free = ((slots.json?.windows ?? []) as {start: string; free: number}[]).filter((w) => w.free > 0);
    if (!free.length) throw new Error('No free window for this professional');
    const slot = free[Math.floor(Math.random() * free.length)]!.start;
    const r = await apiCall(page, '/market/bookings', {
      professional, trade, problem, address: 'E2E test address, not a real home', locality, mode: 'scheduled',
      slot, idempotencyKey: crypto.randomUUID(),
    });
    if (r.status === 201) return r.json as {id: string; ref: string};
    if (r.json?.error !== 'slot_taken') throw new Error('Booking failed: ' + JSON.stringify(r.json));
  }
  throw new Error('No free slot found');
}

/** Cancels the signed-in customer's open (Requested/Accepted/Unassigned) test bookings, accepting any visit charge,, e.g. left by a failed earlier run. */
export async function cancelOpenBookings(page: Page) {
  const list = await apiCall(page, '/market/bookings');
  for (const b of (list.json?.bookings ?? []) as {id: string; status: string}[])
    if (['Requested', 'Accepted', 'Unassigned'].includes(b.status)) await apiCall(page, `/market/bookings/${b.id}/cancel`, {acceptCharge: true});
}

/**
 * Opens the staff console signed in as the demo super admin. The staff session (one hour) is
 * reused across specs, so a full run neither exceeds the sign-in limit (12 per account in 15
 * minutes) nor replays an authenticator code, which the API refuses. A new sign-in waits for a
 * code that has not been used yet. Local demo data only; the state file is git-ignored.
 */
export async function staffSignIn(page: Page, staffUrl = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174') {
  const state = CACHE + '/staff.state.json';
  const used = CACHE + '/staff.last-code';
  if (existsSync(state)) {
    await page.context().addCookies(JSON.parse(readFileSync(state, 'utf8')).cookies);
    await page.goto(staffUrl);
    const signedIn = await page.getByRole('navigation', {name: 'Staff menu'}).waitFor({timeout: 6000}).then(() => true, () => false);
    if (signedIn) return;
  } else await page.goto(staffUrl);
  const last = existsSync(used) ? readFileSync(used, 'utf8').trim() : '';
  let code = '';
  for (let i = 0; i < 6 && !code; i++) {
    const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/demo-staff-code.ps1'], {encoding: 'utf8'});
    const m = out.match(/^(\d{6})\s+\(valid for about (\d+)/m);
    if (m && Number(m[2]) >= 8 && m[1] !== last) code = m[1]!;
    else await page.waitForTimeout(Math.max(2, Number(m?.[2] ?? 9) + 1) * 1000);
  }
  await page.getByLabel('Email address').fill('admin.demo@skillsetu.local');
  await page.getByLabel('Password').fill('DemoAdminPass2026!');
  await page.getByLabel('Authenticator code').fill(code);
  await page.getByRole('button', {name: 'Sign in'}).click();
  await expect(page.getByRole('navigation', {name: 'Staff menu'})).toBeVisible();
  mkdirSync(CACHE, {recursive: true});
  writeFileSync(used, code);
  writeFileSync(state, JSON.stringify({cookies: (await page.context().cookies()).filter((c) => c.name === 'skillsetu_staff')}));
}
