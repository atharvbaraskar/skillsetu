// Phase I sweep: every page template at 390 px. For each page: the security headers are present,
// no Content-Security-Policy violation fires while it loads, it fits the width, axe (WCAG 2.2 AA)
// finds nothing, and a full-page screenshot is saved to test-results. Public pages come from the
// sitemap (all three languages; the 702 locality pages share two templates, so one of each is
// checked), then the signed-in customer and professional pages, then every staff console page.
import {expect, test, type BrowserContext, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {customer, demoLogin} from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';
const PRO = {email: 'suresh.pawar.demo@skillsetu.local', password: 'DemoWorker123!'};
test.use({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});

/** Records CSP violations from the first script onwards. */
async function watch(context: BrowserContext) {
  await context.addInitScript(() => {
    (window as unknown as {__csp: string[]}).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as {__csp: string[]}).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
}
/** The innermost elements that stick out past the right edge, to say what made a page too wide. */
const overflowing = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && ![...e.children].some((c) => c.getBoundingClientRect().right > window.innerWidth + 1))
      .filter((e) => !e.closest('.table-scroll, .staff-nav'))
      .slice(0, 4)
      .map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} "${(e.textContent ?? '').trim().slice(0, 30)}"`)
      .join(', '),
  );
async function check(page: Page, path: string, shot: string, ready = 'main h1') {
  const res = await page.goto(path);
  const problems: string[] = [];
  const headers = res?.headers() ?? {};
  if (!headers['content-security-policy']) problems.push(`${path} no CSP header`);
  if (headers['x-content-type-options'] !== 'nosniff') problems.push(`${path} no nosniff`);
  await expect(page.locator(ready).first()).toBeVisible();
  await page.waitForLoadState('networkidle').catch(() => undefined);
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))) problems.push(`${path} wider than 390 px: ${await overflowing(page)}`);
  const csp = await page.evaluate(() => (window as unknown as {__csp?: string[]}).__csp ?? []);
  problems.push(...csp.map((c) => `${path} CSP violation: ${c}`));
  const {violations} = await new AxeBuilder({page}).withTags(TAGS).analyze();
  problems.push(...violations.map((v) => `${path} axe ${v.id} ${v.nodes.map((n) => n.target).join(' | ').slice(0, 200)}`));
  await page.screenshot({path: test.info().outputPath(shot.replace(/[^a-z0-9-]+/gi, '_') + '.png'), fullPage: true});
  return problems;
}
async function sweep(context: BrowserContext, paths: string[], ready?: (p: string) => string) {
  const problems: string[] = [];
  for (const path of paths) {
    const page = await context.newPage(); // a fresh tab per page keeps memory flat
    try {
      problems.push(...(await check(page, path, path, ready?.(path))));
    } finally {
      await page.close();
    }
  }
  return problems;
}

test('public pages: every template in English, Hindi and Marathi', async ({browser, baseURL}) => {
  test.setTimeout(900_000);
  const context = await browser.newContext({baseURL});
  await watch(context);
  const xml = await (await context.request.get('/sitemap.xml')).text();
  const all = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  const area = all.find((p) => /^\/en\/pune\/[a-z-]+$/.test(p))!;
  const areaTrade = all.find((p) => /^\/en\/pune\/[a-z-]+\/[a-z-]+$/.test(p))!;
  const paths = [...all.filter((p) => !p.includes('/pune/')), area, areaTrade, '/en/find', '/hi/find', '/mr/find', '/en/account', '/en/professionals/759fea91-bfa9-4e61-ac18-19d4489dd65d', '/en/professionals/759fea91-bfa9-4e61-ac18-19d4489dd65d/trust'];
  expect(paths.length).toBeGreaterThan(100);
  const problems = await sweep(context, [...new Set(paths)]);
  console.log(`public sweep: ${new Set(paths).size} pages`);
  expect(problems).toEqual([]);
  await context.close();
});

test('signed-in customer and professional pages', async ({browser, baseURL}) => {
  test.setTimeout(300_000);
  const c = await browser.newContext({baseURL});
  await watch(c);
  const cp = await c.newPage();
  await customer(cp, 'sweep', 'Sweep Customer');
  await cp.close();
  const customerPages = ['/en/find', '/en/bookings', '/en/profile', '/en/help/requests', '/hi/bookings', '/mr/profile'];
  const problems = await sweep(c, customerPages);
  await c.close();
  const p = await browser.newContext({baseURL});
  await watch(p);
  const pp = await p.newPage();
  await demoLogin(pp, PRO.email, PRO.password);
  await pp.close();
  const proPages = ['/en/pro', '/en/pro/jobs', '/en/pro/earnings', '/en/pro/history', '/en/pro/profile', '/en/professional/application', '/hi/pro/earnings', '/mr/pro/jobs'];
  problems.push(...(await sweep(p, proPages)));
  console.log(`signed-in sweep: ${customerPages.length + proPages.length} pages`);
  expect(problems).toEqual([]);
  await p.close();
});

test('staff console: every page', async ({browser}) => {
  test.skip(!existsSync('.env'), 'needs the local demo staff seed');
  test.setTimeout(300_000);
  const context = await browser.newContext();
  await watch(context);
  const page = await context.newPage();
  const res = await page.goto(STAFF_URL);
  expect(res?.headers()['content-security-policy']).toContain("script-src 'self'");
  let code = '';
  for (let i = 0; i < 3 && !code; i++) {
    const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/demo-staff-code.ps1'], {encoding: 'utf8'});
    const m = out.match(/^(\d{6})\s+\(valid for about (\d+)/m);
    if (m && Number(m[2]) >= 8) code = m[1]!;
    else await page.waitForTimeout(9000);
  }
  await page.getByLabel('Email address').fill('admin.demo@skillsetu.local');
  await page.getByLabel('Password').fill('DemoAdminPass2026!');
  await page.getByLabel('Authenticator code').fill(code);
  await page.getByRole('button', {name: 'Sign in'}).click();
  const menu = page.getByRole('navigation', {name: 'Staff menu'});
  await expect(menu).toBeVisible();
  const problems: string[] = [];
  for (const name of await menu.getByRole('button').allTextContents()) {
    await menu.getByRole('button', {name, exact: true}).click();
    await expect(page.locator('main h1').first()).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await expect(page.locator('.skeleton-line').first()).toBeHidden({timeout: 15000}).catch(() => undefined);
    if (!(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))) problems.push(`${name} wider than 390 px: ${await overflowing(page)}`);
    const {violations} = await new AxeBuilder({page}).withTags(TAGS).analyze();
    problems.push(...violations.map((v) => `${name} axe ${v.id} ${v.nodes.map((n) => n.target).join(' | ').slice(0, 200)}`));
    await page.screenshot({path: test.info().outputPath(`staff-${name.replace(/\W+/g, '-')}.png`), fullPage: true});
  }
  problems.push(...(await page.evaluate(() => (window as unknown as {__csp?: string[]}).__csp ?? [])).map((c) => `staff CSP violation: ${c}`));
  expect(problems).toEqual([]);
  await context.close();
});
