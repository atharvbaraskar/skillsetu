import {test, expect} from '@playwright/test';

test('staff preview responds to loss and recovery of connectivity', async ({page, context}) => {
  await page.goto('/staff.html');
  await expect(page.getByRole('heading', {name: 'Staff workspace preview'})).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole('status')).toContainText('You’re offline');
  await context.setOffline(false);
  await expect(page.getByRole('status')).toContainText('Staff workspace preview');
});

test('reduced-motion loading and keyboard retry', async ({page}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {name: 'Loading cases…'})).toBeVisible();
  await expect(page.locator('.skeleton')).toHaveCSS('animation-name', 'none');
  const retry = page.getByRole('button', {name: 'Retry example'});
  await page.keyboard.press('Tab');
  await expect(retry).toBeFocused();
  await expect(retry).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', {name: 'No cases to review'})).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
