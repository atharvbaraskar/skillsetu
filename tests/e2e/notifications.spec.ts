import {expect, test, type Page} from '@playwright/test';
import {apiCall, bookScheduled, customer, demoLogin} from './helpers';

// Uses the local demo professional Suresh Pawar (mason). Each run adds one closed,
// unreviewed test booking with the address "E2E test address, not a real home".
const PRO = {id: 'b514fc5f-1e55-4ee0-b2a8-3cf936007161', email: 'suresh.pawar.demo@skillsetu.local', password: 'DemoWorker123!'};

const bell = (page: Page) => page.getByRole('button', {name: /^Notifications/});
async function openPanel(page: Page) {
  await bell(page).click();
  const panel = page.getByRole('region', {name: 'Notifications'});
  await expect(panel).toBeVisible();
  return panel;
}

test('booking updates reach the other party through the header bell', async ({page, browser}, info) => {
  test.setTimeout(180000);
  await customer(page, 'notify', 'Notify Customer');
  // A reused test customer may still have unread updates from an earlier run.
  expect((await apiCall(page, '/market/notifications/read', {})).status).toBe(200);
  const booking = await bookScheduled(page, PRO.id, 'mason', 'Crack in the balcony wall needs repair', 'kharadi');
  const ref = booking.ref;

  // Professional: the new request shows as unread; "Mark all read" clears the count.
  const pro = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await demoLogin(pro, PRO.email, PRO.password);
  await pro.goto('/en/pro');
  await expect(bell(pro)).toHaveAccessibleName(/Notifications, \d+ unread/);
  let panel = await openPanel(pro);
  await expect(panel.locator('li.unread').first()).toContainText(`New booking request ${ref}`);
  await pro.screenshot({path: info.outputPath('pro-bell.png')});
  await panel.getByRole('button', {name: 'Mark all read'}).click();
  await expect(bell(pro)).toHaveAccessibleName('Notifications');
  await expect(panel.locator('li.unread')).toHaveCount(0);
  await pro.reload();
  await expect(bell(pro)).toHaveAccessibleName('Notifications');

  // Customer page is already open; the 20 s poll picks up the acceptance without a reload.
  await page.goto('/en/bookings');
  await expect(bell(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect((await apiCall(pro, `/market/pro/bookings/${booking.id}/accept`, {})).status).toBe(200);
  await expect(bell(page)).toHaveAccessibleName(/Notifications, 1 unread/, {timeout: 30000});
  panel = await openPanel(page);
  await expect(panel).toContainText(`${ref} was accepted. Share the start code at the door.`);
  // The customer's own request is not echoed back to them.
  await expect(panel).not.toContainText(`New booking request ${ref}`);
  await page.screenshot({path: info.outputPath('customer-bell.png')});
  await panel.getByRole('button', {name: 'Mark all read'}).click();

  // Started → extra work → completed.
  const mine = (await apiCall(page, '/market/bookings')).json.bookings.find((b: {id: string}) => b.id === booking.id);
  expect((await apiCall(pro, `/market/pro/bookings/${booking.id}/start`, {code: mine.startCode})).status).toBe(200);
  const added = await apiCall(pro, `/market/pro/bookings/${booking.id}/items`, {kind: 'material', label: 'Cement bag', quantity: 1, unitPaise: 40000});
  expect(added.status).toBe(200);
  expect((await apiCall(pro, `/market/pro/bookings/${booking.id}/complete`, {})).status).toBe(200);
  await page.reload();
  await expect(bell(page)).toHaveAccessibleName(/Notifications, 3 unread/);
  panel = await openPanel(page);
  await expect(panel).toContainText(`Work started on ${ref}.`);
  await expect(panel).toContainText(`Extra work added to ${ref}: Cement bag. Approve or decline it.`);
  await expect(panel).toContainText(`${ref} is marked complete. Check the bill and pay.`);
  await panel.getByRole('link', {name: new RegExp(`${ref} is marked complete`)}).click();
  await expect(page).toHaveURL(/\/en\/bookings$/);

  // Customer declines the extra line and pays; the professional is told.
  const item = added.json.items.find((i: {label: string}) => i.label === 'Cement bag');
  expect((await apiCall(page, `/market/bookings/${booking.id}/items/${item.id}`, {decision: 'Declined'})).status).toBe(200);
  expect((await apiCall(page, `/market/bookings/${booking.id}/pay`, {method: 'cash'})).status).toBe(200);
  await pro.reload();
  panel = await openPanel(pro);
  await expect(panel).toContainText(`The customer declined extra work on ${ref}.`);
  await expect(panel).toContainText(`${ref} was paid.`);
});

test('notifications need a signed-in customer or professional', async ({page}) => {
  await page.goto('/en');
  await expect(bell(page)).toHaveCount(0);
  expect((await apiCall(page, '/market/notifications')).status).toBe(401);
  expect((await apiCall(page, '/market/notifications/read', {})).status).toBe(401);
});

test('bell panel fits a 390px screen in Marathi', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await customer(page, 'notify', 'Notify Customer');
  await page.goto('/mr/bookings');
  await page.getByRole('button', {name: /^सूचना/}).click();
  const box = await page.getByRole('region', {name: 'सूचना'}).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('signed-in header keeps every menu label on one line at 1280px and 1024px in all languages', async ({page}) => {
  test.setTimeout(120000);
  await customer(page, 'notify', 'Notify Customer');
  for (const width of [1280, 1024]) {
    await page.setViewportSize({width, height: 800});
    for (const locale of ['en', 'hi', 'mr']) {
      await page.goto(`/${locale}/bookings`);
      await expect(page.locator('.notif-button')).toBeVisible();
      const report = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        tallest: Math.max(...[...document.querySelectorAll('.nav-link')].map((n) => n.getBoundingClientRect().height)),
        headerRight: document.querySelector('.nav-actions')!.getBoundingClientRect().right,
      }));
      expect(report.overflow, `${locale} @ ${width}`).toBeLessThanOrEqual(0);
      expect(report.tallest, `${locale} @ ${width}`).toBeLessThanOrEqual(44);
      expect(report.headerRight, `${locale} @ ${width}`).toBeLessThanOrEqual(width);
    }
  }
});
