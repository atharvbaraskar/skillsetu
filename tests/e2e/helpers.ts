import {expect, type Page} from '@playwright/test';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';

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
  await box.getByRole('button', {name: 'Fill code'}).click();
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(box).toContainText('Phone (SMS) code');
  await box.getByRole('button', {name: 'Fill code'}).click();
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page).toHaveURL(/\/en\/find$/);
  return email;
}

/** Calls the API from inside the page, the way the web app does (cookie, origin and CSRF header). */
export async function apiCall(page: Page, path: string, body?: unknown) {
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

/** Signs in as a named throwaway customer, registering it once if needed. */
export async function customer(page: Page, key: string, name = 'E2E Customer') {
  const saved: Record<string, string> = existsSync(ACCOUNTS) ? JSON.parse(readFileSync(ACCOUNTS, 'utf8')) : {};
  const email = new Map(Object.entries(saved)).get(key);
  if (email) {
    await page.goto('/en');
    const r = await apiCall(page, '/login', {email, password: PASSWORD});
    if (r.status === 204) {
      // Restore the expected display name in case an earlier run renamed it.
      await page.evaluate(
        async ({url, name}) => {
          await fetch(url, {method: 'PATCH', credentials: 'include', headers: {'Content-Type': 'application/json', 'X-SkillSetu-Request': '1'}, body: JSON.stringify({displayName: name})});
        },
        {url: API + '/api/v1/auth/me', name},
      );
      await page.goto('/en/find');
      await expect(page.locator('.user-name')).toHaveText(name.split(' ')[0]!);
      return email;
    }
  }
  const fresh = await signUpCustomer(page, name);
  mkdirSync(CACHE, {recursive: true});
  writeFileSync(ACCOUNTS, JSON.stringify({...saved, [key]: fresh}));
  return fresh;
}

/** Removes every saved address of the signed-in customer so a test starts clean. */
export async function clearAddresses(page: Page) {
  const list = await apiCall(page, '/market/addresses');
  for (const a of (list.json?.addresses ?? []) as {id: string}[]) await apiCall(page, `/market/addresses/${a.id}/remove`, {});
}

/** Signs in with a documented local demo account (docs/DEMO_SCRIPT.md). */
export async function demoLogin(page: Page, email: string, password: string) {
  await page.goto('/en');
  const r = await apiCall(page, '/login', {email, password});
  expect(r.status).toBe(204);
}

/** Books a professional for a random future 15-minute slot, retrying if that slot is already taken. */
export async function bookScheduled(page: Page, professional: string, trade: string, problem: string) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const slot = new Date(Date.now() + (2 + Math.floor(Math.random() * 26)) * 86400000);
    slot.setUTCHours(3 + Math.floor(Math.random() * 10), [0, 15, 30, 45][Math.floor(Math.random() * 4)]!, 0, 0);
    const r = await apiCall(page, '/market/bookings', {
      professional, trade, problem, address: 'E2E test address, not a real home', mode: 'scheduled',
      slot: slot.toISOString(), idempotencyKey: crypto.randomUUID(),
    });
    if (r.status === 201) return r.json as {id: string; ref: string};
    if (r.json?.error !== 'slot_taken') throw new Error('Booking failed: ' + JSON.stringify(r.json));
  }
  throw new Error('No free slot found');
}
