import {expect, test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {apiCall, bookScheduled, cancelOpenBookings, customer, demoLogin} from './helpers';

// Phase E: the professional agrees to share location for one booking; the customer follows it on
// an OpenStreetMap map (tiles stubbed here, so the test needs no internet); "Simulate travel
// (demo)" is labelled simulated; arrival ends sharing. Then the professional's Earnings and Job
// history pages. Local demo professional Prakash Gaikwad (mechanic, Katraj).
const PRO = {id: '759fea91-bfa9-4e61-ac18-19d4489dd65d', email: 'prakash.gaikwad.demo@skillsetu.local', password: 'DemoWorker123!'};
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// 1×1 transparent PNG instead of real OpenStreetMap tiles.
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

test('live location with consent, simulated travel, live map, earnings and job history; 390 px', async ({page, browser}, info) => {
  test.setTimeout(240000);
  await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({status: 200, contentType: 'image/png', body: TILE}));
  await page.setViewportSize({width: 390, height: 844});
  await customer(page, 'track', 'Track Customer');
  await cancelOpenBookings(page);
  const job = await bookScheduled(page, PRO.id, 'mechanic', 'Scooter will not start after rain', 'katraj');

  // The professional's phone: location permission granted, near Swargate.
  const proContext = await browser.newContext({baseURL: test.info().project.use.baseURL, permissions: ['geolocation'], geolocation: {latitude: 18.5018, longitude: 73.8636, accuracy: 25}});
  const pro = await proContext.newPage();
  await demoLogin(pro, PRO.email, PRO.password);
  expect((await apiCall(pro, `/market/pro/bookings/${job.id}/accept`, {})).status).toBe(200);
  await pro.goto('/en/pro/jobs');
  const card = pro.locator('.booking-card', {hasText: job.ref});
  await card.getByRole('button', {name: 'On my way'}).click();
  const consent = pro.getByRole('dialog', {name: 'Share your live location with this customer?'});
  await expect(consent).toContainText('Points are deleted after 24 hours.');
  await consent.getByRole('button', {name: 'Share location'}).click();
  await expect(card.getByText(/Sharing your live location with this customer until you tap Arrived/)).toBeVisible();
  await expect(card.getByText(/Last sent/)).toBeVisible({timeout: 20000});

  // The customer sees the live map with an estimated, straight-line arrival.
  await page.goto('/en/bookings');
  const live = page.locator('.booking-card', {hasText: job.ref}).getByRole('region', {name: 'Live location'});
  await expect(live).toContainText(/Arriving (in \d+ min|now)/);
  await expect(live).toContainText(/[\d.]+ km in a straight line/); // real GPS is never sent to a router
  await expect(live).toContainText('Live from the professional’s phone');
  await expect(live.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
  await expect(live.locator('.track-rider-badge')).toBeVisible(); // the professional
  await expect(live.locator('.track-home-pin')).toBeVisible(); // the customer's area, not the address
  expect((await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path: info.outputPath('live-map-390.png'), fullPage: true});

  // Simulated travel is labelled as such; the open stream brings it without a reload.
  await card.getByRole('button', {name: 'Stop sharing'}).click();
  await card.getByRole('button', {name: 'Simulate travel (demo)'}).click();
  await expect(pro.getByText(/Simulated travel started \(demo\)/)).toBeVisible();
  await expect(live).toContainText('Simulated travel (demo), not real GPS', {timeout: 20000});
  await expect(live.locator('.track-rider-badge.simulated')).toBeVisible();
  const track = (await apiCall(page, `/market/bookings/${job.id}/track`)).json;
  expect(track.point.source).toBe('simulated');
  expect(track.demoTools).toBeUndefined();

  // Arrived ends it: no map, no points, and no more points accepted.
  await card.getByRole('button', {name: 'Arrived'}).click();
  await expect(card.getByRole('button', {name: 'Simulate travel (demo)'})).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.booking-card', {hasText: job.ref}).getByRole('region', {name: 'Visit progress'})).toContainText('Your professional has arrived.');
  await expect(page.getByRole('region', {name: 'Live location'})).toHaveCount(0);
  const after = (await apiCall(page, `/market/bookings/${job.id}/track`)).json;
  expect([after.live, after.point]).toEqual([false, null]);
  expect((await apiCall(pro, `/market/pro/bookings/${job.id}/location`, {lat: 18.5, lng: 73.86, accuracy: 10})).json.error).toBe('tracking_closed');

  // Earnings and job history (phone width, then desktop).
  await pro.setViewportSize({width: 390, height: 844});
  await pro.goto('/en/pro/earnings');
  await expect(pro.getByRole('heading', {level: 1, name: 'Earnings'})).toBeVisible();
  await expect(pro.getByText('SkillSetu commission')).toBeVisible();
  await expect(pro.locator('.tab-bar .tab.active')).toHaveText('Earnings');
  const chartOrEmpty = pro.locator('.earn-chart, .empty-state');
  await expect(chartOrEmpty.first()).toBeVisible();
  if (await pro.locator('.earn-chart').count()) {
    await pro.getByRole('button', {name: 'Show as table'}).click();
    await expect(pro.getByRole('table')).toBeVisible();
    await expect(pro.getByRole('table').getByRole('row')).toHaveCount(13);
  }
  await pro.getByRole('button', {name: 'By month'}).click();
  await expect(pro.getByRole('button', {name: 'By month'})).toHaveAttribute('aria-pressed', 'true');
  expect((await new AxeBuilder({page: pro}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  expect(await pro.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await pro.goto('/hi/pro/history');
  await expect(pro.getByRole('heading', {level: 1, name: 'काम का इतिहास'})).toBeVisible();
  await expect(pro.locator('.booking-card, .empty-state').first()).toBeVisible();
  expect((await new AxeBuilder({page: pro}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await pro.setViewportSize({width: 1366, height: 900});
  await pro.goto('/en/pro/earnings');
  await expect(pro.locator('.earn-chart, .empty-state').first()).toBeVisible();
  expect((await new AxeBuilder({page: pro}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await pro.screenshot({path: info.outputPath('earnings-1366.png'), fullPage: true});
  // The professional header gained Earnings: it still fits a small laptop.
  await pro.setViewportSize({width: 1024, height: 768});
  await expect(pro.getByRole('link', {name: 'Earnings'}).first()).toBeVisible();
  expect(await pro.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1024);

  await cancelOpenBookings(page);
  await proContext.close();
});
