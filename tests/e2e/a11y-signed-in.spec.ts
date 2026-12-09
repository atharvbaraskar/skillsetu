import {expect, test, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {customer, demoLogin} from './helpers';

// Automated WCAG 2.2 AA checks for signed-in pages at phone width (390 px).
// The public pages are covered by tests/public/public.spec.ts.
const PRO = {email: 'suresh.pawar.demo@skillsetu.local', password: 'DemoWorker123!'};
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function check(page: Page, path: string, ready: string) {
  await page.goto(path);
  await expect(page.locator(ready).first()).toBeVisible();
  await expect(page.locator('main h1')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path + ' fits 390 px').toBeTruthy();
  const {violations} = await new AxeBuilder({page}).withTags(TAGS).analyze();
  return violations.map((v) => `${path} ${v.id} ${v.nodes.map((n) => n.target).join(' | ')}`);
}

test.use({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});

test('customer pages pass automated accessibility checks at phone width', async ({page}) => {
  test.setTimeout(120000);
  await customer(page, 'notify', 'Notify Customer');
  const found: string[] = [];
  found.push(...(await check(page, '/en/profile', '.profile-card')));
  found.push(...(await check(page, '/hi/profile', '.profile-card')));
  found.push(...(await check(page, '/en/bookings', '.booking-card, .empty-state')));
  found.push(...(await check(page, '/mr/bookings', '.booking-card, .empty-state')));
  // The notification panel is checked open (English page, so the bell's name is known).
  await page.goto('/en/bookings');
  await page.getByRole('button', {name: /^Notifications/}).click();
  await expect(page.getByRole('region', {name: 'Notifications'})).toBeVisible();
  const {violations} = await new AxeBuilder({page}).include('.notif-panel').withTags(TAGS).analyze();
  found.push(...violations.map((v) => `notification panel ${v.id} ${v.nodes.map((n) => n.target).join(' | ')}`));
  expect(found).toEqual([]);
});

test('professional pages pass automated accessibility checks at phone width', async ({page}) => {
  test.setTimeout(120000);
  await demoLogin(page, PRO.email, PRO.password);
  const found: string[] = [];
  found.push(...(await check(page, '/en/pro', '.stats-grid, .stat-card')));
  found.push(...(await check(page, '/en/pro/jobs', '.booking-card, .empty-state')));
  found.push(...(await check(page, '/hi/pro/jobs', '.booking-card, .empty-state')));
  found.push(...(await check(page, '/mr/pro/profile', '.form-panel')));
  expect(found).toEqual([]);
});
