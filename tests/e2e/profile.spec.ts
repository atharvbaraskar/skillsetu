import {expect, test} from '@playwright/test';

test('worker cards link to a public profile with only public fields, reviews and a Book button', async ({page}, info) => {
  await page.goto('/en');
  const card = page.locator('.worker-card').first();
  const name = (await card.locator('h3').textContent())!.trim();
  await card.getByRole('link', {name, exact: true}).click();
  await expect(page).toHaveURL(/\/en\/professionals\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', {level: 1, name})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Confirmed skills'})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Reviews from real jobs'})).toBeVisible();
  await expect(page.locator('.skill-pill').first()).toBeVisible();
  // No contact details are rendered.
  await expect(page.locator('main')).not.toContainText(/\+91|@skillsetu\.local/);
  await page.screenshot({path: info.outputPath('profile-desktop.png'), fullPage: true});

  await page.getByRole('button', {name: 'Book', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: `Book ${name}`});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', {name: 'Sign in to book'})).toHaveAttribute('href', /next=%2Fen%2Fprofessionals%2F/);
});

test('find results link names to profiles; unknown ids show a friendly empty state', async ({page}) => {
  await page.goto('/en/find?trade=electrician');
  const link = page.locator('.match-card h3 a').first();
  await expect(link).toHaveAttribute('href', /\/en\/professionals\/[0-9a-f-]{36}$/);
  await page.goto('/en/professionals/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('heading', {name: 'This professional is not listed'})).toBeVisible();
});

test('profile at 390px in Marathi has no horizontal overflow', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/mr');
  const href = await page.locator('.worker-card h3 a').first().getAttribute('href');
  await page.goto(href!);
  await expect(page.locator('main h1')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});
