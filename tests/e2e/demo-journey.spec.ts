// The external demo, end to end, exactly as a presenter clicks it (docs/DEMO_SCRIPT.md §3b):
// a new customer signs up with an email code, describes a problem, books the demo electrician
// Rahul Patil (Kothrud) "as soon as possible" (he is online for urgent jobs), follows him on the live map (simulated travel, labelled so), shares the
// start code, approves an extra part, pays with the demo UPI button (no money moves), downloads
// the receipt and leaves a review. Everything here is synthetic.
//
// As a test:      npx playwright test -c playwright.stack.config.ts tests/e2e/demo-journey.spec.ts --retries=0
// As a recording: set DEMO_RECORD=demo-recording (folder for the two videos and the screenshots)
//                 and DEMO_PACE_MS=1500 (pause between steps so viewers can follow).
//                 DEMO_RECORD_PRO=off records only the customer's window (less memory).
import {expect, test, type Page} from '@playwright/test';
import {mkdirSync} from 'node:fs';
import {apiCall, demoLogin} from './helpers';

const RAHUL = {email: 'rahul.patil.demo@skillsetu.local', password: 'DemoWorker123!'};
const RECORD = process.env.DEMO_RECORD;
const PACE = Number(process.env.DEMO_PACE_MS ?? 0);
const VIEW = {width: 1280, height: 800};

test('external demo: sign up with an email code → book → live map → start code → extra part → pay → receipt → review', async ({browser}) => {
  test.setTimeout(420000);
  if (RECORD) mkdirSync(RECORD, {recursive: true});
  const base = test.info().project.use.baseURL;
  const video = RECORD ? {recordVideo: {dir: RECORD, size: VIEW}} : {};
  let shot = 0;
  const snap = async (page: Page, name: string) => {
    if (RECORD) await page.screenshot({path: `${RECORD}/${String(++shot).padStart(2, '0')}-${name}.png`});
  };
  const pause = (page: Page, factor = 1) => (PACE ? page.waitForTimeout(PACE * factor) : Promise.resolve());

  const customerContext = await browser.newContext({baseURL: base, viewport: VIEW, ...video});
  const page = await customerContext.newPage();
  // The customer has picked their area (Kothrud) with the header chip.
  await page.addInitScript(() => localStorage.setItem('skillsetu.locality', JSON.stringify({slug: 'kothrud', name: 'Kothrud'})));

  // 0. Rahul is signed in on his phone and online for urgent jobs, so "As soon as possible" is offered.
  const proContext = await browser.newContext({baseURL: base, viewport: VIEW, ...(process.env.DEMO_RECORD_PRO === 'off' ? {} : video)});
  const pro = await proContext.newPage();
  await demoLogin(pro, RAHUL.email, RAHUL.password);
  expect((await apiCall(pro, '/market/pro/online', {online: true})).status).toBe(200);

  // 1. Sign up with an email code (and the phone code, both shown in the local development mailbox).
  await page.goto('/en');
  await snap(page, 'home');
  await pause(page);
  const stamp = Date.now().toString(36);
  await page.goto('/en/account?mode=register');
  await page.getByLabel('Your name').fill('Aditi Joshi');
  await page.getByLabel('Email address').fill(`demo.${stamp}@skillsetu.local`);
  await page.getByLabel('Mobile number').fill('9' + String(Math.floor(1e8 + Math.random() * 9e8)));
  await page.getByLabel('Password').fill('DemoJourney123!');
  await page.getByRole('checkbox').check();
  await pause(page);
  await page.getByRole('button', {name: 'Create account'}).click();
  const box = page.getByRole('note', {name: 'Development mailbox'});
  await expect(box).toContainText('Email code');
  await snap(page, 'email-code');
  await pause(page);
  const emailCode = (await box.locator('strong').textContent())!.trim();
  await page.getByLabel('Code sent to your email').fill(emailCode);
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page.getByText('Email verified. Now enter the code sent to your phone.')).toBeVisible();
  await expect(box.locator('strong')).not.toHaveText(emailCode);
  await box.getByRole('button', {name: 'Fill code'}).click();
  await pause(page, 0.5);
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page).toHaveURL(/\/en\/find$/);
  await expect(page.locator('.user-name')).toHaveText('Aditi');

  // 2. Describe the problem; the AI suggests the trade; the ranked electricians in Kothrud.
  await page.getByLabel('Describe your problem').fill('My ceiling fan is making a grinding noise');
  await pause(page);
  await page.getByRole('button', {name: 'Find help'}).click();
  const ai = page.locator('.ai-card');
  await expect(ai.getByRole('heading', {level: 2})).toHaveText('Electrical work');
  const rahul = page.locator('.match-card', {hasText: 'Rahul Patil'});
  await expect(rahul).toBeVisible();
  await snap(page, 'ai-and-matches');
  await pause(page, 2);

  // 3. Book Rahul as soon as possible: address, "As soon as possible", review the price and policy, confirm.
  await rahul.getByRole('button', {name: 'Book'}).click();
  const dialog = page.getByRole('dialog', {name: /^Book /});
  await dialog.getByLabel('Service address').fill('Flat 4, Demo Residency, Kothrud (synthetic address)');
  await pause(page, 0.5);
  await dialog.getByRole('button', {name: 'Next: choose a time'}).click();
  await dialog.getByRole('radiogroup', {name: 'When'}).getByRole('radio', {name: 'As soon as possible'}).click();
  await pause(page, 0.5);
  await dialog.getByRole('button', {name: 'Next: review'}).click();
  await expect(dialog.getByText('As soon as possible').first()).toBeVisible();
  await expect(dialog.getByText('Visit and inspection charge')).toBeVisible();
  await snap(page, 'booking-review');
  await pause(page, 1.5);
  await dialog.getByRole('button', {name: 'Confirm booking'}).click();
  await expect(page).toHaveURL(/\/en\/bookings$/);
  const booking = (await apiCall(page, '/market/bookings')).json.bookings.find((b: {status: string; problem: string}) => b.status === 'Requested' && b.problem.includes('grinding'));
  const card = page.locator('.booking-card', {hasText: booking.ref});
  await expect(card).toBeVisible();
  await snap(page, 'booking-sent');
  await pause(page);

  // 4. Rahul (second browser) accepts, taps "On my way" and starts the demo travel.
  await pro.goto('/en/pro/jobs');
  const job = pro.locator('.booking-card', {hasText: 'My ceiling fan is making a grinding noise'}).filter({has: pro.getByRole('button', {name: 'Accept'})}).first();
  await expect(job).toBeVisible();
  await snap(pro, 'pro-new-request');
  await pause(pro);
  await job.getByRole('button', {name: 'Accept'}).click();
  const proCard = pro.locator('.booking-card', {hasText: booking.ref});
  await expect(proCard.getByRole('button', {name: 'On my way'})).toBeVisible();
  await page.reload();
  await expect(card.getByText(/Start code/)).toBeVisible();
  await snap(page, 'accepted-start-code');
  await pause(page);
  await proCard.getByRole('button', {name: 'On my way'}).click();
  await pro.getByRole('dialog', {name: 'Share your live location with this customer?'}).getByRole('button', {name: 'Go without sharing'}).click();
  await proCard.getByRole('button', {name: 'Simulate travel (demo)'}).click();
  await expect(pro.getByText(/Simulated travel started \(demo\)/)).toBeVisible();
  await snap(pro, 'pro-on-the-way');

  // 5. The customer follows him on the live map: the marker moves every few seconds.
  await page.reload();
  const live = card.getByRole('region', {name: 'Live location'});
  await expect(live).toContainText(/Arriving (in \d+ min|now)/, {timeout: 30000});
  await expect(live).toContainText('Simulated travel (demo), not real GPS');
  await expect(live.locator('.track-rider-badge.simulated')).toBeVisible();
  await expect(live.locator('.track-home-pin')).toBeVisible();
  await live.scrollIntoViewIfNeeded();
  const first = await live.locator('.track-detail').textContent();
  await snap(page, 'live-map-start');
  // The distance left shrinks as the marker moves along the route.
  await expect(live.locator('.track-detail')).not.toHaveText(first!, {timeout: 30000});
  await pause(page, 8);
  await snap(page, 'live-map-closer');
  await pause(page, 8);
  await snap(page, 'live-map-nearly-there');

  // 6. Rahul arrives; the customer reads out the start code; he starts the job.
  await proCard.getByRole('button', {name: 'Arrived'}).click();
  await page.reload();
  await expect(card).toContainText('Your professional has arrived. Share the start code at the door.');
  const code = (await apiCall(page, '/market/bookings')).json.bookings.find((b: {id: string}) => b.id === booking.id).startCode as string;
  await snap(page, 'arrived');
  await pause(page);
  await proCard.getByLabel('Customer start code').fill(code);
  await proCard.getByRole('button', {name: 'Start job'}).click();
  await expect(pro.getByText('Start code verified. Job in progress.')).toBeVisible();

  // 7. He adds a part for approval and marks the job complete.
  await proCard.getByPlaceholder('e.g. Replace capacitor').fill('Replace fan capacitor');
  await proCard.getByLabel('Unit price in rupees').fill('250');
  await proCard.getByLabel('Kind').selectOption('material');
  await snap(pro, 'pro-extra-part');
  await pause(pro);
  await proCard.getByRole('button', {name: 'Add for approval'}).click();
  await expect(pro.getByText('Extra work sent to the customer for approval.')).toBeVisible();
  await proCard.getByRole('button', {name: 'Mark complete'}).click();
  await expect(proCard.locator('.status-badge').first()).toHaveText(/Completed|Work done/);

  // 8. The customer approves the part, pays (demo UPI: no money moves), downloads the receipt.
  await page.reload();
  await expect(card.getByText('Extra work needs your approval')).toBeVisible();
  await snap(page, 'approve-extra');
  await pause(page);
  await card.getByRole('button', {name: 'Approve'}).click();
  const pay = card.getByRole('button', {name: 'Pay with UPI (demo)'});
  await expect(pay).toBeEnabled();
  await snap(page, 'bill');
  await pause(page);
  await pay.click();
  await expect(page.getByText('Payment recorded (simulated UPI, no money moved).')).toBeVisible();
  await expect(card.locator('.status-badge').first()).toHaveText('Closed');
  const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', {name: 'Receipt (PDF)'}).click()]);
  expect(download.suggestedFilename()).toBe(`SkillSetu-receipt-${booking.ref}.pdf`);
  if (RECORD) await download.saveAs(`${RECORD}/receipt-${booking.ref}.pdf`);
  await snap(page, 'paid');
  await pause(page);

  // 9. The review.
  await card.getByRole('button', {name: 'Leave review'}).click();
  const review = page.getByRole('dialog', {name: 'How did it go?'});
  await review.getByRole('radio', {name: '5 stars'}).click();
  await review.getByLabel('Review').fill('Arrived on time, found the worn capacitor quickly and explained the bill. (Demo review)');
  await snap(page, 'review');
  await pause(page);
  await review.getByRole('button', {name: 'Submit review'}).click();
  await expect(review).toBeHidden();
  const done = (await apiCall(page, '/market/bookings')).json.bookings.find((b: {id: string}) => b.id === booking.id);
  expect(done.status).toBe('Closed');
  expect(done.review.rating).toBe(5);
  // The receipt keeps the booked time ("as soon as possible", today) apart from when the work was done.
  const receipt = (await apiCall(page, `/market/bookings/${booking.id}/receipt`)).json;
  expect(receipt.booking.mode).toBe('now');
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', {timeZone: 'Asia/Kolkata'});
  expect(day(receipt.booking.requestedAt)).toBe(day(receipt.booking.completedAt));
  expect(Date.parse(receipt.booking.requestedAt)).toBeLessThanOrEqual(Date.parse(receipt.booking.completedAt));
  expect(day(receipt.booking.completedAt)).toBe(day(receipt.payment.paidAt));
  await pause(page, 2);
  await snap(page, 'reviewed');

  await proContext.close();
  await customerContext.close();
});
