import {expect, test} from '@playwright/test';
import {apiCall, clearAddresses, customer} from './helpers';

test('customer edits their name, saves and removes addresses, and picks a saved address when booking', async ({page}, info) => {
  test.setTimeout(120000);
  await customer(page, 'profile');
  await clearAddresses(page);

  // The header avatar opens the profile.
  await page.reload();
  await page.getByRole('link', {name: /My profile \(E2E Customer\)/}).click();
  await expect(page).toHaveURL(/\/en\/profile$/);
  await expect(page.getByRole('heading', {level: 1, name: 'My profile'})).toBeVisible();
  await expect(page.getByText('No saved addresses yet.')).toBeVisible();

  // Display name.
  await page.getByLabel('Display name').fill('Asha Patil');
  await page.getByRole('button', {name: 'Save name'}).click();
  await expect(page.locator('.user-name')).toHaveText('Asha');
  await expect(page.getByRole('button', {name: 'Save name'})).toBeDisabled();

  // Two addresses.
  const form = page.locator('form').filter({has: page.getByRole('heading', {name: 'Add an address'})});
  await form.getByLabel('Label').fill('Home');
  await form.getByLabel('Address', {exact: true}).fill('Flat 4, Sai Residency, Lane 7');
  await form.getByLabel('Locality').selectOption('kothrud');
  await form.getByRole('button', {name: 'Save address'}).click();
  await expect(page.locator('.address-list li')).toHaveCount(1);
  await form.getByLabel('Label').fill('Office');
  await form.getByLabel('Address', {exact: true}).fill('3rd floor, Baner Road');
  await form.getByLabel('Locality').selectOption('baner');
  await form.getByRole('button', {name: 'Save address'}).click();
  await expect(page.locator('.address-list li')).toHaveCount(2);
  await expect(page.locator('.address-list')).toContainText('Flat 4, Sai Residency, Lane 7 · Kothrud');
  await page.screenshot({path: info.outputPath('customer-profile.png'), fullPage: true});

  await page.getByRole('button', {name: 'Remove Office'}).click();
  // Removing an address asks "Are you sure?" first.
  await page.getByRole('dialog').getByRole('button', {name: 'Remove address'}).click();
  await expect(page.locator('.address-list li')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.address-list li')).toHaveCount(1);
  await expect(page.locator('.address-list')).toContainText('Home');

  // The booking modal offers the saved address and fills the fields from it.
  await page.goto('/en');
  const card = page.locator('.worker-card').first();
  const name = (await card.locator('h3').textContent())!.trim();
  await card.getByRole('link', {name, exact: true}).click();
  await page.getByRole('button', {name: 'Book', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: `Book ${name}`});
  await dialog.getByLabel('Saved address').selectOption({label: 'Home · Flat 4, Sai Residency, Lane 7 · Kothrud'});
  await expect(dialog.getByLabel('Service address')).toHaveValue('Flat 4, Sai Residency, Lane 7');
  await expect(dialog.getByLabel('Locality')).toHaveValue('kothrud');
  await page.screenshot({path: info.outputPath('booking-saved-address.png')});
});

test('addresses are owner-only: another customer cannot list or remove them', async ({browser}) => {
  test.setTimeout(150000);
  const baseURL = test.info().project.use.baseURL;
  const a = await (await browser.newContext({baseURL})).newPage();
  await customer(a, 'owner-a', 'Owner One');
  await clearAddresses(a);
  const created = await apiCall(a, '/market/addresses', {label: 'Home', line: 'Owner one private address'});
  expect(created.status).toBe(201);
  const id = created.json.addresses[0].id as string;

  const b = await (await browser.newContext({baseURL})).newPage();
  await customer(b, 'owner-b', 'Other Two');
  const listed = await apiCall(b, '/market/addresses');
  expect(listed.status).toBe(200);
  expect(JSON.stringify(listed.json)).not.toContain('Owner one private address');
  const removed = await apiCall(b, `/market/addresses/${id}/remove`, {});
  expect(removed.status).toBe(404);

  // Still there for the owner; anonymous callers are refused.
  expect((await apiCall(a, '/market/addresses')).json.addresses).toHaveLength(1);
  const anon = await (await browser.newContext({baseURL})).newPage();
  await anon.goto('/en');
  expect((await apiCall(anon, '/market/addresses')).status).toBe(401);
});

test('profile page at 390px in Hindi and Marathi has no horizontal overflow', async ({page}) => {
  test.setTimeout(120000);
  await page.setViewportSize({width: 390, height: 844});
  await customer(page, 'profile');
  for (const locale of ['hi', 'mr']) {
    await page.goto(`/${locale}/profile`);
    await expect(page.locator('.profile-card').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

test('a rate limit or server error on /me does not sign the customer out; a real 401 does', async ({page}) => {
  test.setTimeout(90000);
  await customer(page, 'profile');
  let failures = 2;
  await page.route('**/api/v1/auth/me', async (route) => {
    if (route.request().method() === 'GET' && failures > 0) {
      failures -= 1;
      await route.fulfill({status: failures ? 429 : 503, contentType: 'application/json', body: '{"error":"try_later"}'});
    } else await route.fallback();
  });
  await page.goto('/en/bookings');
  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  await expect(page.getByText('Sign in with a customer account')).toHaveCount(0);
  await expect(page.locator('.user-name')).toHaveText('E2E', {timeout: 10000});
  expect(failures).toBe(0);

  await page.unroute('**/api/v1/auth/me');
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({status: 401, contentType: 'application/json', body: '{"error":"unauthenticated"}'}));
  await page.reload();
  await expect(page.getByText('Sign in with a customer account')).toBeVisible();
});
