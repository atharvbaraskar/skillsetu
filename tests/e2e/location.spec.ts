import {expect, test} from '@playwright/test';

test('header area selector is saved, survives reload and drives home and find', async ({page}, info) => {
  await page.goto('/en');
  const chip = page.locator('.location-desktop');
  await expect(chip).toContainText('Select area');
  await chip.click();
  const dialog = page.getByRole('dialog', {name: 'Where do you need help?'});
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Search Pune areas').fill('ban');
  await expect(dialog.getByRole('button', {name: /Kothrud/})).toHaveCount(0);
  await dialog.getByRole('button', {name: 'Baner'}).click();
  await expect(dialog).toBeHidden();
  await expect(chip).toContainText('Baner, Pune');
  await expect(page.locator('.workers-section .place-line')).toContainText('Showing professionals near Baner');
  await expect(page.locator('.worker-card').first()).toContainText('Baner');
  await page.screenshot({path: info.outputPath('home-desktop-baner.png')});

  await page.reload();
  await expect(chip).toContainText('Baner, Pune');

  await page.goto('/en/find?trade=plumber');
  await expect(page.locator('.find-form select')).toHaveCount(0);
  await expect(page.getByRole('heading', {level: 2, name: /near Baner/})).toBeVisible();
  await expect(page.locator('.side-panel')).toContainText('Baner, Pune');
  await expect(page.locator('.match-card').first()).toBeVisible();
  await page.screenshot({path: info.outputPath('find-desktop-baner.png')});

  // Changing the area from the Find page re-ranks the results and updates the header.
  await page.locator('.side-panel').getByRole('button', {name: 'Change area', exact: true}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Kothrud'}).click();
  await expect(page.getByRole('heading', {level: 2, name: /near Kothrud/})).toBeVisible();
  await expect(chip).toContainText('Kothrud, Pune');
});

test('GPS picks the nearest locality and stores only the area', async ({browser}) => {
  const context = await browser.newContext({geolocation: {latitude: 18.5600, longitude: 73.8070}, permissions: ['geolocation']});
  const page = await context.newPage();
  await page.goto('/en/find');
  await page.locator('.location-desktop').click();
  await page.getByRole('button', {name: 'Use my current location'}).click();
  await expect(page.locator('.location-desktop')).toContainText('Aundh, Pune');
  const stored = await page.evaluate(() => localStorage.getItem('skillsetu.locality'));
  expect(JSON.parse(stored ?? '{}')).toEqual({slug: 'aundh', name: 'Aundh'});
  await context.close();
});

test('mobile: area sits under the logo bar without overflow in all languages', async ({page}, info) => {
  await page.setViewportSize({width: 390, height: 844});
  for (const path of ['/en', '/hi/find', '/mr/bookings']) {
    await page.goto(path);
    const row = page.locator('.location-row .location-button');
    await expect(row).toBeVisible();
    await expect(page.locator('.location-desktop')).toBeHidden();
    const [bar, chip] = await Promise.all([page.locator('.nav-inner').boundingBox(), row.boundingBox()]);
    expect(chip!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  }
  await page.goto('/en');
  await page.locator('.location-row .location-button').click();
  await page.screenshot({path: info.outputPath('mobile-picker.png')});
});
