import {expect, test} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {apiCall, bookScheduled, cancelOpenBookings, customer, demoLogin} from './helpers';

// Local demo professional Amit Kulkarni (carpenter). The test cancels its bookings at the end.
const PRO = {id: '1fe5aac0-97e1-4a72-96c9-92476a6f583f', email: 'amit.kulkarni.demo@skillsetu.local', password: 'DemoWorker123!'};
const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';

test('customer reschedules, follows the simulated trip and reports a safety problem; staff sees it privately', async ({page, browser}, info) => {
  test.setTimeout(240000);
  await customer(page, 'care', 'Care Customer');
  await cancelOpenBookings(page);
  const a = await bookScheduled(page, PRO.id, 'carpenter', 'Wardrobe door hinge is broken');
  const b = await bookScheduled(page, PRO.id, 'carpenter', 'Second visit used to test the slot guard');
  const bSlot = (await apiCall(page, '/market/bookings')).json.bookings.find((x: {id: string}) => x.id === b.id).slotStart as string;

  // The server refuses the professional's other booked window; the picker only offers free ones.
  const aSlot = (await apiCall(page, '/market/bookings')).json.bookings.find((x: {id: string}) => x.id === a.id).slotStart as string;
  const clash = await apiCall(page, `/market/bookings/${a.id}/reschedule`, {slot: new Date(bSlot).toISOString()});
  expect(clash.status).toBe(409);
  expect(clash.json.error).toBe('slot_taken');
  await page.goto('/en/bookings');
  const cardA = page.locator('.booking-card', {hasText: a.ref});
  await cardA.getByRole('button', {name: 'Reschedule'}).click();
  let dialog = page.getByRole('dialog', {name: 'Reschedule visit'});
  const times = dialog.getByRole('radiogroup', {name: 'Time'}).getByRole('radio');
  await expect(times.first()).toBeVisible();
  await times.first().click();
  await expect(times.first()).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', {name: 'Confirm new time'}).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`Visit moved. ${a.ref} is now on the new time.`)).toBeVisible();
  const moved = (await apiCall(page, '/market/bookings')).json.bookings.find((x: {id: string}) => x.id === a.id);
  expect(Date.parse(moved.slotStart)).not.toBe(Date.parse(aSlot));
  expect(Date.parse(moved.slotStart)).not.toBe(Date.parse(bSlot));
  expect(moved.events.map((e: {event: string}) => e.event)).toContain('Rescheduled');
  const free = moved.slotStart as string;

  // Only the customer may reschedule.
  const pro = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await demoLogin(pro, PRO.email, PRO.password);
  expect((await apiCall(pro, `/market/bookings/${a.id}/reschedule`, {slot: free})).status).toBe(403);

  // Accepted → the customer sees the trip card before the professional sets out.
  expect((await apiCall(pro, `/market/pro/bookings/${a.id}/accept`, {})).status).toBe(200);
  await page.reload();
  const trip = cardA.getByRole('region', {name: 'Visit progress'});
  await expect(trip).toContainText('The professional has not set out yet.');
  await expect(trip).toContainText('Estimated');
  await expect(trip.locator('li[aria-current="step"]')).toHaveText('Accepted');

  // The professional taps "On my way" (going without sharing location) then "Arrived".
  await pro.goto('/en/pro/jobs');
  const proCard = pro.locator('.booking-card', {hasText: a.ref});
  await proCard.getByRole('button', {name: 'On my way'}).click();
  await pro.getByRole('dialog', {name: 'Share your live location with this customer?'}).getByRole('button', {name: 'Go without sharing'}).click();
  await expect(proCard.getByRole('button', {name: 'Arrived'})).toBeVisible();
  await page.reload();
  await expect(trip).toContainText(/Expected around .+ \(about \d+ min\)\./);
  await expect(trip.locator('li[aria-current="step"]')).toHaveText('On the way');
  await page.getByRole('button', {name: /^Notifications/}).click();
  await expect(page.getByRole('region', {name: 'Notifications'})).toContainText(`Your professional is on the way for ${a.ref}.`);
  await page.keyboard.press('Escape');
  await page.screenshot({path: info.outputPath('trip-on-the-way.png'), fullPage: true});
  await proCard.getByRole('button', {name: 'Arrived'}).click();
  await expect(proCard.getByRole('button', {name: 'On my way'})).toHaveCount(0);
  await page.reload();
  await expect(trip).toContainText('Your professional has arrived. Share the start code at the door.');
  // Tapping again is refused: stages only move forward.
  expect((await apiCall(pro, `/market/pro/bookings/${a.id}/on-the-way`, {})).status).toBe(409);

  // Report a problem / SOS: shows 112, never claims to dispatch help, records a private report.
  await cardA.getByRole('button', {name: 'Report a problem / SOS'}).click();
  dialog = page.getByRole('dialog', {name: 'Report a problem'});
  await expect(dialog.getByRole('link', {name: 'Call 112'})).toHaveAttribute('href', 'tel:112');
  await expect(dialog).toContainText('SkillSetu cannot send emergency help.');
  await dialog.getByLabel('I feel unsafe').check();
  await expect(dialog.getByRole('checkbox')).toBeChecked();
  await expect(dialog.getByRole('checkbox')).toBeDisabled();
  await dialog.getByLabel('Details (optional)').fill('E2E test report, not a real incident');
  await dialog.getByRole('button', {name: 'Send report to support'}).click();
  await expect(dialog.getByRole('status')).toContainText(/Report RPT-[0-9A-F]{8} recorded\./);
  const reference = (await dialog.getByRole('status').locator('strong').textContent())!.match(/RPT-[0-9A-F]{8}/)![0];
  await page.screenshot({path: info.outputPath('report-sent.png')});
  await dialog.getByRole('button', {name: 'Close'}).click();

  // The professional's booking view and notifications do not mention the report.
  const proView = await apiCall(pro, '/market/pro/bookings');
  expect(JSON.stringify(proView.json)).not.toContain('E2E test report');
  expect(JSON.stringify((await apiCall(pro, '/market/notifications')).json)).not.toMatch(/report/i);

  // Staff (support / super admin) sees it as urgent and marks it handled. Needs the local demo staff seed.
  if (existsSync('.env')) {
    const staff = await (await browser.newContext()).newPage();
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
    await expect(staff.getByText('Open problem reports')).toBeVisible();
    const menu = staff.getByRole('navigation', {name: 'Staff menu'});
    const row = staff.locator('.admin-row', {hasText: reference});
    // Three sessions share 127.0.0.1 and the API allows 120 requests a minute per IP, so
    // reopen the tab until the list loads instead of failing on a "Too many attempts" banner.
    await expect(async () => {
      await menu.getByRole('button', {name: 'Bookings'}).click();
      await menu.getByRole('button', {name: 'Reports'}).click();
      await expect(row).toBeVisible({timeout: 4000});
    }).toPass({timeout: 90000, intervals: [5000, 10000, 15000]});
    await expect(row).toContainText(`URGENT · Safety concern · ${reference}`);
    await expect(row).toContainText(`Booking ${a.ref}`);
    await staff.screenshot({path: info.outputPath('staff-reports.png'), fullPage: true});
    await row.getByRole('button', {name: 'Mark handled'}).click();
    // Closing a report asks "Are you sure?" first.
    await staff.getByRole('dialog').getByRole('button', {name: 'Mark handled'}).click();
    await expect(row.getByRole('button', {name: 'Mark handled'})).toHaveCount(0);
    await expect(row).toContainText('Closed');
    // Close test reports left open by earlier failed runs so the demo queue stays clean.
    const stale = staff.locator('.admin-row', {hasText: 'E2E test report, not a real incident'}).getByRole('button', {name: 'Mark handled'});
    while (await stale.count()) {
      const before = await stale.count();
      await stale.first().click();
      await staff.getByRole('dialog').getByRole('button', {name: 'Mark handled'}).click();
      await expect(stale).toHaveCount(before - 1);
    }
  }

  // Clean up: free both slots (the first visit is past "On my way", so its charge is accepted).
  expect((await apiCall(page, `/market/bookings/${a.id}/cancel`, {acceptCharge: true})).status).toBe(200);
  expect((await apiCall(page, `/market/bookings/${b.id}/cancel`, {})).status).toBe(200);
});

test('booking care screens fit 390px in Hindi and Marathi', async ({page, browser}) => {
  test.setTimeout(180000);
  await page.setViewportSize({width: 390, height: 844});
  await customer(page, 'care', 'Care Customer');
  await cancelOpenBookings(page);
  const a = await bookScheduled(page, PRO.id, 'carpenter', 'Kitchen shelf is loose');
  const pro = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await demoLogin(pro, PRO.email, PRO.password);
  await apiCall(pro, `/market/pro/bookings/${a.id}/accept`, {});
  await apiCall(pro, `/market/pro/bookings/${a.id}/on-the-way`, {});
  for (const [locale, report] of [['hi', 'समस्या / SOS'], ['mr', 'अडचण / SOS']] as const) {
    await page.goto(`/${locale}/bookings`);
    const card = page.locator('.booking-card', {hasText: a.ref});
    await expect(card.locator('.trip-card')).toBeVisible();
    await card.getByRole('button', {name: report}).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, locale).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
  }
  // After "On my way" the visit charge applies and must be accepted explicitly (§7.4).
  expect((await apiCall(page, `/market/bookings/${a.id}/cancel`, {})).json.error).toBe('cancel_charge_applies');
  expect((await apiCall(page, `/market/bookings/${a.id}/cancel`, {acceptCharge: true})).status).toBe(200);
});
