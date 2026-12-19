// Phase I PWA: the manifest is complete, the service worker controls the page, Chrome reports no
// installability errors, and any SkillSetu page (public or signed in) shows the offline page when
// the network is gone.
import {expect, test} from '@playwright/test';

test('installable web app with an offline page', async ({page, context}) => {
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({start_url: '/en', display: 'standalone', short_name: 'SkillSetu'});
  expect(manifest.icons.map((i: {sizes: string}) => i.sizes)).toEqual(['192x192', '512x512']);
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBeTruthy();

  await page.goto('/en');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBeTruthy();
  // Chrome's own installability check (the same one behind the install prompt).
  const cdp = await context.newCDPSession(page);
  const {installabilityErrors} = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors).toEqual([]);

  await context.setOffline(true);
  for (const path of ['/hi/help', '/en/bookings', '/mr/pro/jobs']) {
    await page.goto(path);
    await expect(page.getByText('You’re offline. Reconnect and reload to read the guides.')).toBeVisible();
    await expect(page.getByRole('link', {name: /Try again/})).toBeVisible();
  }
  await context.setOffline(false);
  await page.getByRole('link', {name: /Try again/}).click();
  await expect(page.locator('main h1').first()).toBeVisible();
  await expect(page.getByText('You’re offline.')).toHaveCount(0);
});
