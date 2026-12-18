// Phase G on screen: payment choices, receipt PDF download, the professional's payouts panel and the
// finance Payouts console. Uses the demo painter Meena Shinde and a throwaway customer; jobs made
// here are synthetic ("E2E test address, not a real home"). No real money moves anywhere: without
// Razorpay test keys the demo UPI button is offered; with them, "Pay online (test mode)" replaces it
// and Checkout is stubbed here, so no payment is ever attempted by this spec.
// The server side of online payments (order, signature, capture, webhook, idempotency, ledger,
// payouts) is covered against a stand-in Razorpay in services/api/test/payments.integration.ts.
import {expect, test, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {existsSync, readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {apiCall, bookScheduled, cancelOpenBookings, customer, demoLogin} from './helpers';

const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const axe = async (page: Page) => (await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id + ':' + v.nodes.map((n) => n.html.slice(0, 160)).join(' | '));
const PAINTER = {email: 'meena.shinde.demo@skillsetu.local', password: 'DemoWorker123!'};

async function finishedJob(page: Page, pro: Page, problem: string) {
  const r = await apiCall(page, '/market/professionals?trade=painter');
  const id = (r.json.professionals ?? r.json.results).find((p: {name: string}) => p.name === 'Meena Shinde').id as string;
  const b = await bookScheduled(page, id, 'painter', problem, 'hadapsar');
  expect((await apiCall(pro, `/market/pro/bookings/${b.id}/accept`, {})).status).toBe(200);
  const code = (await apiCall(page, '/market/bookings')).json.bookings.find((x: {id: string}) => x.id === b.id).startCode;
  expect((await apiCall(pro, `/market/pro/bookings/${b.id}/start`, {code})).status).toBe(200);
  expect((await apiCall(pro, `/market/pro/bookings/${b.id}/complete`, {})).status).toBe(200);
  return b;
}

test('pay, then download the receipt PDF; the professional sees payouts and the receipt', async ({page, browser}) => {
  test.setTimeout(180000);
  await customer(page, 'payments', 'Payments Customer');
  await cancelOpenBookings(page);
  const pro = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await demoLogin(pro, PAINTER.email, PAINTER.password);
  const b = await finishedJob(page, pro, 'Door frame needs a fresh coat (E2E payments)');
  const config = (await apiCall(page, '/market/payments/config')).json as {online: unknown; simulatedUpi: boolean; cash: boolean};

  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/en/bookings');
  const card = page.locator('.booking-card', {hasText: b.ref});
  await expect(card.getByRole('button', {name: 'I paid cash'})).toBeVisible();
  if (config.online) {
    // Test keys set: online replaces the demo button. Checkout is stubbed and dismissed: nothing is charged.
    await expect(card.getByRole('button', {name: 'Pay with UPI (demo)'})).toHaveCount(0);
    await page.route('https://checkout.razorpay.com/v1/checkout.js', (route) => route.fulfill({
      contentType: 'text/javascript',
      body: 'window.Razorpay = function (o) { this.on = function () {}; this.open = function () { setTimeout(function () { o.modal.ondismiss(); }, 50); }; };',
    }));
    await card.getByRole('button', {name: 'Pay online (test mode)'}).click();
    await expect(page.getByText('Payment not finished. Nothing was charged')).toBeVisible();
    await card.getByRole('button', {name: 'I paid cash'}).click();
  } else {
    await expect(card.getByRole('button', {name: 'Pay online (test mode)'})).toHaveCount(0);
    expect(await axe(page)).toEqual([]);
    await card.getByRole('button', {name: 'Pay with UPI (demo)'}).click();
    await expect(page.getByText('Payment recorded (simulated UPI, no money moved).')).toBeVisible();
  }
  await expect(card.locator('.status-badge').first()).toHaveText('Closed');

  // The receipt downloads as a PDF (fetched with the session, not a bare link).
  const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', {name: 'Receipt (PDF)'}).click()]);
  expect(download.suggestedFilename()).toBe(`SkillSetu-receipt-${b.ref}.pdf`);
  expect(readFileSync(await download.path()).subarray(0, 5).toString()).toBe('%PDF-');
  await expect(page.getByText('Receipt downloaded.')).toBeVisible();
  const receipt = (await apiCall(page, `/market/bookings/${b.id}/receipt`)).json;
  expect(receipt.number).toMatch(/^SSR-\d{4}-\d{6}$/);
  expect(receipt.payment.method).toBe(config.online ? 'cash' : 'upi-simulated');
  expect(await axe(page)).toEqual([]);

  // Hindi labels for the same button.
  await page.goto('/hi/bookings');
  await expect(page.locator('.booking-card', {hasText: b.ref}).getByRole('button', {name: 'रसीद (PDF)'})).toBeVisible();

  // The professional: payouts panel on Earnings and the receipt in Job history.
  await pro.setViewportSize({width: 390, height: 844});
  await pro.goto('/en/pro/earnings');
  const payouts = pro.getByRole('region', {name: 'Payouts'});
  await expect(payouts).toContainText('Owed to you');
  await expect(payouts).toContainText('Cash you collected');
  await expect(payouts).toContainText('no real money moves');
  expect(await axe(pro)).toEqual([]);
  await pro.screenshot({path: test.info().outputPath('pro-payouts-390.png'), fullPage: true});
  await pro.goto('/en/pro/history');
  await expect(pro.locator('.booking-card', {hasText: b.ref}).getByRole('button', {name: 'Receipt (PDF)'})).toBeVisible();
  await pro.context().close();
});

test('finance console: payouts page explains no real money moves; 1366 and 390 px', async ({browser}) => {
  test.skip(!existsSync('.env'), 'needs the local demo staff seed');
  const context = await browser.newContext({viewport: {width: 1366, height: 900}});
  const staff = await context.newPage();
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
  await staff.getByRole('navigation', {name: 'Staff menu'}).getByRole('button', {name: 'Payouts'}).click();
  await expect(staff.getByRole('heading', {level: 1, name: 'Payouts'})).toBeVisible();
  await expect(staff.getByText('No real money moves:')).toBeVisible();
  await expect(staff.getByRole('heading', {name: 'Owed to professionals'})).toBeVisible();
  await expect(staff.getByRole('heading', {name: 'Payouts', level: 2})).toBeVisible();
  expect((await new AxeBuilder({page: staff}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);

  // A paid booking offers the receipt to staff.
  await staff.getByRole('navigation', {name: 'Staff menu'}).getByRole('button', {name: 'Bookings'}).click();
  await staff.getByRole('button', {name: 'Closed', exact: true}).click();
  const button = staff.getByRole('button', {name: /^Download receipt for /}).first();
  await expect(button).toBeVisible();
  const [download] = await Promise.all([staff.waitForEvent('download'), button.click()]);
  expect(readFileSync(await download.path()).subarray(0, 5).toString()).toBe('%PDF-');

  await staff.getByRole('navigation', {name: 'Staff menu'}).getByRole('button', {name: 'Payouts'}).click();
  await expect(staff.getByRole('heading', {name: 'Owed to professionals'})).toBeVisible();
  await staff.setViewportSize({width: 390, height: 844});
  await staff.screenshot({path: test.info().outputPath('payouts-390.png'), fullPage: true});
  await context.close();
});
