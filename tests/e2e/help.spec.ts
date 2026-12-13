// Phase Q6: help centre (12 articles, search, live rule numbers) in en/hi/mr at 1366 and
// 390 px, and a help request from a booking card through the staff Support queue: reply with
// "wait for the requester", the requester's answer, and closing with a reason.
// "Customer not available" needs the booked window to have started, so it is covered with a
// fake clock in services/api/test/tickets.integration.ts.
// Uses the demo painter Meena Shinde and a throwaway customer; the booking uses the address
// "E2E test address, not a real home" and is cancelled at the end.
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {expect, test, type Browser, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {apiCall, bookScheduled, cancelOpenBookings, customer} from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const axe = async (page: Page) => (await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id + ':' + v.nodes.map((n) => n.html.slice(0, 160)).join(' | '));
const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';

async function staffConsole(browser: Browser) {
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
  await staff.getByRole('navigation', {name: 'Staff menu'}).getByRole('button', {name: 'Support'}).click();
  await expect(staff.getByRole('heading', {level: 1, name: 'Help requests'})).toBeVisible();
  return staff;
}

test('help centre: twelve articles, search and live rule numbers in three languages', async ({page}) => {
  await page.setViewportSize({width: 1366, height: 900});
  await page.goto('/en/help');
  await expect(page.getByRole('heading', {level: 1, name: 'Help centre'})).toBeVisible();
  await expect(page.locator('.help-articles a')).toHaveCount(12);
  await page.getByLabel('Search help').fill('zzqx');
  await expect(page.getByRole('status')).toContainText('No article matches');
  await page.getByLabel('Search help').fill('cancel');
  await page.locator('.help-results').getByRole('link', {name: /Cancelling and lateness/}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Cancelling and lateness'})).toBeVisible();
  const late = (await apiCall(page, '/market/settings')).json.settings.find((s: {key: string}) => s.key === 'late_arrival_free_cancel_minutes').value;
  await expect(page.locator('.article-body')).toContainText(`more than ${late} minutes late`);
  expect(await axe(page)).toEqual([]);

  for (const [locale, heading, search, article] of [['hi', 'सहायता केंद्र', 'स्टार्ट कोड', 'स्टार्ट कोड'], ['mr', 'मदत केंद्र', 'पेमेंट', 'कामाचे पेमेंट']] as const) {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto(`/${locale}/help`);
    await expect(page.getByRole('heading', {level: 1, name: heading})).toBeVisible();
    await expect(page.locator('.help-articles a')).toHaveCount(12);
    await page.locator('#help-q').fill(search);
    await expect(page.locator('.help-results')).toContainText(article);
    expect(await axe(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }

  // The request list is private: signed out it asks to sign in and is not indexed.
  await page.goto('/en/help/requests');
  await expect(page.getByRole('heading', {name: 'Sign in to see your help requests'})).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

test('help request from a booking: staff reply, requester answers, staff closes with a reason', async ({page, browser}) => {
  test.setTimeout(180000);
  await customer(page, 'help', 'Help Customer');
  await cancelOpenBookings(page);
  const pros = await apiCall(page, '/market/professionals?trade=painter');
  const meena = (pros.json.professionals ?? pros.json.results).find((p: {name: string}) => p.name === 'Meena Shinde').id as string;
  const b = await bookScheduled(page, meena, 'painter', 'Ceiling paint is peeling', 'hadapsar');

  await page.setViewportSize({width: 1366, height: 900});
  await page.goto('/en/bookings');
  await page.locator('.booking-card', {hasText: b.ref}).getByRole('button', {name: 'Get help'}).click();
  const dialog = page.getByRole('dialog', {name: 'Get help'});
  await expect(dialog).toContainText('Call 112');
  await expect(dialog).toContainText('Support hours: 10 AM–6 PM');
  expect(await axe(page)).toEqual([]);
  await dialog.getByLabel('What is it about?').selectOption('payment');
  const subject = 'Question about the visit charge ' + Date.now();
  await dialog.getByLabel('Subject').fill(subject);
  await dialog.getByLabel('Tell us what happened').fill('Is the visit charge waived if the painter does the work?');
  await dialog.getByRole('button', {name: 'Send help request'}).click();
  await expect(page).toHaveURL(/\/en\/help\/requests\?id=/);
  const detail = page.getByRole('region', {name: /Help request HR-/});
  await expect(detail.getByRole('heading', {name: subject})).toBeVisible();
  await expect(detail).toContainText('Booking ' + b.ref);
  await expect(detail).toContainText('Support will reply by');

  if (existsSync('.env')) {
    const staff = await staffConsole(browser);
    const row = staff.locator('.admin-row', {hasText: subject});
    await row.getByRole('button', {name: 'Open'}).click();
    const modal = staff.getByRole('dialog');
    await expect(modal).toContainText('Booking ' + b.ref);
    await modal.getByLabel('Reply to the requester').fill('Yes. Which day was the visit?');
    await modal.getByLabel('Wait for the requester').check();
    await modal.getByRole('button', {name: 'Send reply'}).click();
    await expect(modal.locator('.ticket-thread')).toContainText('Which day was the visit?');
    expect(await axe(staff)).toEqual([]);

    // The requester sees "New reply" and "Waiting for your reply"; staff names stay private.
    await page.setViewportSize({width: 390, height: 844});
    await page.goto('/mr/help/requests');
    const listed = page.locator('.ticket-row', {hasText: subject});
    await expect(listed).toContainText('नवे उत्तर');
    await expect(listed).toContainText('तुमच्या उत्तराची प्रतीक्षा');
    await listed.click();
    const mr = page.getByRole('region', {name: /मदत विनंती HR-/});
    await expect(mr).toContainText('SkillSetu सहाय्य');
    await expect(mr).not.toContainText('Demo');
    expect(await axe(page)).toEqual([]);
    await mr.getByLabel('तुमचे उत्तर').fill('It is booked for this week.');
    await mr.getByRole('button', {name: 'उत्तर पाठवा'}).click();
    await expect(mr.locator('.ticket-thread')).toContainText('It is booked for this week.');

    await modal.getByRole('button', {name: 'Close with a reason'}).click();
    await modal.getByLabel(/Reason for closing/).fill('Answered: the visit charge is waived when the work is done.');
    await modal.getByRole('button', {name: 'Close request'}).click();
    await expect(modal).toContainText('reason: Answered');
    await staff.context().close();

    await page.reload();
    await expect(page.getByRole('region', {name: /मदत विनंती HR-/})).toContainText('ही मदत विनंती बंद आहे');
    await expect(page.getByRole('region', {name: /मदत विनंती HR-/})).toContainText('Answered: the visit charge is waived');
  } else {
    // Without the staff seed the requester can still close their own request.
    await detail.getByRole('button', {name: 'Close request'}).click();
    await page.getByRole('dialog').getByRole('button', {name: 'Yes, close it'}).click();
    await expect(detail).toContainText('This help request is closed');
  }
  await cancelOpenBookings(page);
});
