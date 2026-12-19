// Phase H on screen: the staff menu follows the role's permissions; Customers search, history and
// suspend or reactivate with a reason (on a throwaway e2e customer, reactivated at the end);
// Analytics with the synthetic-data notice and a table view; the Audit log filtered to that
// decision; Catalogue physical checks, skills and localities; the physical-check panel on a case
// (read only). Needs the local demo staff seed (.env).
import {expect, test, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {apiCall, customer} from './helpers';

const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const axe = async (page: Page) => (await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id + ':' + v.nodes.map((n) => n.html.slice(0, 120)).join(' | '));

async function staffLogin(page: Page) {
  await page.goto(STAFF_URL);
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
  await expect(page.getByRole('navigation', {name: 'Staff menu'})).toBeVisible();
}
const menu = (page: Page) => page.getByRole('navigation', {name: 'Staff menu'});

test('staff console: people, suspension with a reason, analytics, audit log, catalogue and physical checks', async ({page, browser}, info) => {
  test.skip(!existsSync('.env'), 'needs the local demo staff seed');
  test.setTimeout(180000);
  // A throwaway customer to suspend and reactivate.
  await customer(page, 'suspension', 'Suspension Testcustomer');
  const me = (await apiCall(page, '/me')).json as {id: string};

  const staff = await (await browser.newContext({viewport: {width: 1366, height: 900}})).newPage();
  await staffLogin(staff);
  // A super admin's menu has every page.
  await expect(menu(staff).getByRole('button')).toHaveText(['Overview', 'Verification', 'Bookings', 'Support', 'Reports', 'Fraud signals', 'Customers', 'Professionals', 'Payouts', 'Analytics', 'Catalogue', 'Audit log']);

  // Customers: search, open, suspend with a reason (confirmed), then reactivate.
  await menu(staff).getByRole('button', {name: 'Customers'}).click();
  await staff.getByLabel('Search customers').fill('Suspension Testcustomer');
  await staff.getByRole('button', {name: 'Search'}).click();
  const row = staff.locator('.admin-row', {hasText: 'Suspension Testcustomer'});
  await expect(row).toContainText('Synthetic');
  await expect(row).toContainText('@skillsetu.local');
  expect(await axe(staff)).toEqual([]);
  await row.getByRole('button', {name: 'Open Suspension Testcustomer'}).click();
  const dialog = staff.getByRole('dialog', {name: 'Suspension Testcustomer'});
  await expect(dialog).toContainText('Status history');
  await dialog.getByLabel(/Reason for suspending/).fill('E2E test of suspension (synthetic account)');
  await dialog.getByRole('button', {name: 'Suspend…'}).click();
  await expect(staff.getByRole('dialog', {name: 'Suspend Suspension Testcustomer?'})).toContainText('appeal to support within 14 days');
  await staff.getByRole('button', {name: 'Suspend account'}).click();
  await expect(staff.getByText(/^Suspended\. 1 sessions ended/)).toBeVisible();
  await expect(dialog).toContainText('Suspended by Demo Admin');
  expect(await axe(staff)).toEqual([]);
  // The customer is signed out.
  expect((await apiCall(page, '/me')).status).toBe(401);
  await dialog.getByLabel(/Reason for reactivating/).fill('E2E test finished, account restored');
  await dialog.getByRole('button', {name: 'Reactivate…'}).click();
  await staff.getByRole('button', {name: 'Reactivate account'}).click();
  await expect(staff.getByText('Reactivated.')).toBeVisible();
  await staff.keyboard.press('Escape');

  // Audit log: the two decisions, filtered.
  await menu(staff).getByRole('button', {name: 'Audit log'}).click();
  await staff.getByLabel('Area').selectOption('account');
  await staff.getByLabel('Text').fill('E2E test');
  await staff.getByRole('button', {name: 'Apply filters'}).click();
  const audit = staff.locator('.audit-table tbody tr');
  await expect(audit.first()).toContainText('Reactivated');
  await expect(audit.filter({hasText: 'E2E test of suspension (synthetic account)'}).first()).toContainText('Suspended');
  expect(await axe(staff)).toEqual([]);

  // Analytics: real counts, the synthetic notice and a table view.
  await menu(staff).getByRole('button', {name: 'Analytics'}).click();
  await expect(staff.getByRole('heading', {name: 'Platform analytics'})).toBeVisible();
  await expect(staff.getByText('Mostly synthetic data')).toBeVisible();
  await expect(staff.getByText('Bookings created', {exact: true})).toBeVisible();
  await expect(staff.getByRole('heading', {name: 'Verification turnaround'})).toBeVisible();
  await expect(staff.getByRole('heading', {name: 'Fraud signals by type'})).toBeVisible();
  const perDay = staff.getByRole('region', {name: 'Bookings created per day'});
  await perDay.getByRole('button', {name: 'Show as table'}).click();
  await expect(perDay.locator('tbody tr')).toHaveCount(31);
  expect(await axe(staff)).toEqual([]);

  // Catalogue: physical checks (electrical required by default), skills and localities.
  await menu(staff).getByRole('button', {name: 'Catalogue'}).click();
  await expect(staff.getByRole('button', {name: 'Physical check: required (Electrical)'})).toBeVisible();
  await expect(staff.getByRole('heading', {name: 'Skills professionals apply for'})).toBeVisible();
  await expect(staff.getByRole('heading', {name: 'Pune localities'})).toBeVisible();
  await staff.getByRole('button', {name: 'Edit locality Kothrud'}).click();
  await expect(staff.getByRole('dialog', {name: 'Edit locality · Kothrud'})).toBeVisible();
  expect(await axe(staff)).toEqual([]);
  await staff.keyboard.press('Escape');

  // A verification case shows the physical-check panel (read only here).
  await menu(staff).getByRole('button', {name: 'Verification'}).click();
  await staff.locator('.admin-row').first().getByRole('button').first().click();
  await expect(staff.getByRole('heading', {name: 'Physical verification'})).toBeVisible();
  expect(await axe(staff)).toEqual([]);

  // 390 px: the staff menu scrolls sideways instead of disappearing.
  await staff.setViewportSize({width: 390, height: 844});
  await menu(staff).getByRole('button', {name: 'Analytics'}).click();
  await expect(menu(staff)).toBeVisible();
  await expect(staff.getByRole('heading', {name: 'Platform analytics'})).toBeVisible();
  await expect(staff.getByText('Bookings created', {exact: true})).toBeVisible();
  expect(await staff.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await staff.screenshot({path: info.outputPath('analytics-390.png'), fullPage: true});
  await menu(staff).getByRole('button', {name: 'Customers'}).click();
  await expect(staff.locator('.admin-row').first()).toBeVisible();
  expect(await staff.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await staff.screenshot({path: info.outputPath('customers-390.png'), fullPage: true});
  expect(me.id).toBeTruthy();
  await staff.context().close();
});
