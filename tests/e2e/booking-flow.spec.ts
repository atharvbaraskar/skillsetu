// Phase Q3/Q4: the booking stepper (details → free window → review with a held slot → confirm),
// "Book best match" with a decline that leaves the job unassigned and "Search again", and the
// professional's availability screen. 1366 and 390 px, en/hi/mr, axe WCAG 2.2 AA.
// Uses the local demo painter Meena Shinde (the only painter) and throwaway customers; every
// booking made here is cancelled at the end.
import {expect, test, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {API, apiCall, cancelOpenBookings, customer, demoLogin} from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const axe = async (page: Page) => (await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id + ':' + v.nodes.map((n) => n.html.slice(0, 160)).join(' | '));
const PAINTER = {email: 'meena.shinde.demo@skillsetu.local', password: 'DemoWorker123!'};

/** Details → first free window → review. Leaves the dialog on the review step. */
async function stepToReview(page: Page, dialog: ReturnType<Page['getByRole']>, labels = {address: 'Service address', next: 'Next: choose a time', time: 'Time', review: 'Next: review'}) {
  await dialog.getByLabel(labels.address).fill('E2E test address, not a real home');
  await dialog.getByRole('button', {name: labels.next}).click();
  const times = dialog.getByRole('radiogroup', {name: labels.time}).getByRole('radio');
  await expect(times.first()).toBeVisible();
  await times.first().click();
  await dialog.getByRole('button', {name: labels.review}).click();
}

test('customer books a chosen professional: free window, held slot, price and policy, confirm', async ({page}) => {
  test.setTimeout(120000);
  await customer(page, 'flow', 'Flow Customer');
  await cancelOpenBookings(page);
  await page.setViewportSize({width: 1366, height: 900});
  await page.goto('/en/find?trade=painter');
  await page.locator('.match-card').first().getByRole('button', {name: 'Book'}).click();
  const dialog = page.getByRole('dialog', {name: /^Book /});
  await expect(dialog.getByRole('list', {name: 'Booking steps'})).toBeVisible();
  await stepToReview(page, dialog);
  await expect(dialog.getByText('Visit and inspection charge')).toBeVisible();
  await expect(dialog.getByText('Waived when the work is done')).toBeVisible();
  await expect(dialog.getByText('Platform fee')).toBeVisible();
  await expect(dialog.getByText('Cancel free until the professional accepts.')).toBeVisible();
  await expect(dialog.getByRole('timer')).toContainText('We are holding this time for you');
  expect(await axe(page)).toEqual([]);
  await dialog.getByRole('button', {name: 'Confirm booking'}).click();
  await expect(page).toHaveURL(/\/en\/bookings$/);
  await expect(page.getByText(/^Booking SS-.* sent to /)).toBeVisible();
  const list = (await apiCall(page, '/market/bookings')).json.bookings as {status: string; dispatch: string; mode: string}[];
  expect(list.some((b) => b.status === 'Requested' && b.dispatch === 'chosen' && b.mode === 'scheduled')).toBe(true);
  await cancelOpenBookings(page);
});

test('best match names nobody until acceptance; a decline leaves it unassigned and the customer searches again', async ({page, browser}) => {
  test.setTimeout(180000);
  await customer(page, 'flow-best', 'Best Customer');
  await cancelOpenBookings(page);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/en/find?trade=painter');
  await page.getByRole('button', {name: 'Book best match'}).click();
  const dialog = page.getByRole('dialog', {name: 'Book best match'});
  await stepToReview(page, dialog);
  await expect(dialog.getByText('Best available verified professional').first()).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await dialog.getByRole('button', {name: 'Confirm booking'}).click();
  await expect(page).toHaveURL(/\/en\/bookings$/);
  const mine = (await apiCall(page, '/market/bookings')).json.bookings.find((b: {status: string}) => b.status === 'Requested');
  expect(mine.dispatch).toBe('best_match');
  expect(mine.professional).toBeNull();
  const card = page.locator('.booking-card', {hasText: mine.ref});
  await expect(card).toContainText('Finding a professional · asked 1 so far');
  await expect(card).not.toContainText('Meena');
  await expect(card.getByRole('button', {name: 'Reschedule'})).toHaveCount(0);

  // The only painter declines: nobody else is eligible, so the job becomes unassigned.
  const pro = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await demoLogin(pro, PAINTER.email, PAINTER.password);
  const declined = await apiCall(pro, `/market/pro/bookings/${mine.id}/decline`, {});
  expect(declined.status).toBe(200);
  expect(declined.json.status).toBe('Declined');
  await page.reload();
  await expect(card).toContainText('No professional accepted in time');
  await expect(card.locator('.status-badge').first()).toHaveText('Nobody accepted yet');
  expect(await axe(page)).toEqual([]);

  await card.getByRole('button', {name: 'Search again'}).click();
  const retry = page.getByRole('dialog', {name: 'Search again'});
  const times = retry.getByRole('radiogroup', {name: 'Time'}).getByRole('radio');
  await expect(times.first()).toBeVisible();
  await times.nth(1).click();
  await retry.getByRole('button', {name: 'Search again'}).click();
  await expect(retry).toBeHidden();
  await expect(page.getByText(`Searching again for ${mine.ref}.`)).toBeVisible();
  await expect(card).toContainText('Finding a professional · asked 1 so far');
  const again = (await apiCall(page, '/market/bookings')).json.bookings.find((b: {id: string}) => b.id === mine.id);
  expect(again.status).toBe('Requested');
  expect(again.events.map((e: {event: string}) => e.event)).toEqual(expect.arrayContaining(['Offer declined', 'No professional accepted in time', 'Searching again']));
  await cancelOpenBookings(page);
  await pro.context().close();
});

test('booking steps and slot picker in Hindi and Marathi at 390 px', async ({page}) => {
  test.setTimeout(120000);
  await customer(page, 'flow', 'Flow Customer');
  await page.setViewportSize({width: 390, height: 844});
  const words = {
    hi: {book: 'बुक करें', steps: 'बुकिंग के चरण', address: 'सेवा का पता', next: 'आगे: समय चुनें', time: 'समय', review: 'आगे: जाँचें', visit: 'विज़िट और जाँच शुल्क', confirm: 'बुकिंग पक्की करें'},
    mr: {book: 'बुक करा', steps: 'बुकिंगच्या पायऱ्या', address: 'सेवेचा पत्ता', next: 'पुढे: वेळ निवडा', time: 'वेळ', review: 'पुढे: तपासा', visit: 'भेट आणि तपासणी शुल्क', confirm: 'बुकिंग निश्चित करा'},
  };
  for (const [l, w] of Object.entries(words)) {
    await page.goto(`/${l}/find?trade=painter`);
    await page.locator('.match-card').first().getByRole('button', {name: w.book}).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('list', {name: w.steps})).toBeVisible();
    await stepToReview(page, dialog, {address: w.address, next: w.next, time: w.time, review: w.review});
    await expect(dialog.getByText(w.visit)).toBeVisible();
    await expect(dialog.getByRole('button', {name: w.confirm})).toBeVisible();
    const box = await dialog.getByRole('button', {name: w.confirm}).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
});

test('professional sets hours, a daily cap, time off and goes online and offline (390 px, mr; 1366 px, en)', async ({page}) => {
  test.setTimeout(120000);
  await demoLogin(page, PAINTER.email, PAINTER.password);
  const before = (await apiCall(page, '/market/pro/availability')).json;
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/mr/pro');
  const online = page.locator('.online-card');
  await expect(online).toContainText('तातडीच्या कामांसाठी');
  await online.getByRole('switch').click();
  await expect(online.getByRole('switch')).toHaveAttribute('aria-checked', String(!before.online));
  await online.getByRole('switch').click();
  await expect(online.getByRole('switch')).toHaveAttribute('aria-checked', String(before.online));
  await page.goto('/mr/pro/profile');
  await expect(page.getByRole('heading', {name: 'कामाच्या वेळा'})).toBeVisible();
  expect(await axe(page)).toEqual([]);

  await page.setViewportSize({width: 1366, height: 900});
  await page.goto('/en/pro/profile');
  const panel = page.locator('.availability-panel');
  await panel.getByLabel('Most jobs in one day').selectOption('4');
  await panel.getByRole('button', {name: 'Save working hours'}).click();
  await expect(page.getByText('Working hours saved.')).toBeVisible();
  expect((await apiCall(page, '/market/pro/availability')).json.dailyCap).toBe(4);
  const day = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  await panel.getByLabel('First day').fill(day);
  await panel.getByLabel('Last day').fill(day);
  await panel.getByLabel('Note (optional)').fill('E2E time off');
  await panel.getByRole('button', {name: 'Add time off'}).click();
  await expect(page.getByText('Time off added.')).toBeVisible();
  const row = panel.locator('.time-off-list li', {hasText: 'E2E time off'});
  await expect(row).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await row.getByRole('button', {name: 'Remove'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Remove time off'}).click();
  await expect(row).toHaveCount(0);

  // Restore the demo professional's cap exactly as it was.
  await page.evaluate(async ({url, body}) => {
    await fetch(url, {method: 'PATCH', credentials: 'include', headers: {'Content-Type': 'application/json', 'X-SkillSetu-Request': '1'}, body: JSON.stringify(body)});
  }, {url: API + '/api/v1/auth/market/pro/availability', body: {hours: before.hours, dailyCap: before.dailyCap}});
  expect((await apiCall(page, '/market/pro/availability')).json.dailyCap).toBe(before.dailyCap);
});
