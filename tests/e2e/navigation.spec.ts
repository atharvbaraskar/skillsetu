// Phase Q1: phone tab bar (390 px) and desktop header (1366 px) in en/hi/mr, the sign-out
// confirm dialog, translated filter chips, and axe WCAG 2.2 AA on each.
import {expect, test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {customer, demoLogin} from './helpers';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const axe = async (page: import('@playwright/test').Page) => (await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id + ':' + v.nodes.map((n) => n.html.slice(0, 160)).join(' | '));
const tabs = {en: ['Home', 'Services', 'Help', 'Log in'], hi: ['होम', 'सेवाएँ', 'मदद', 'लॉग इन'], mr: ['होम', 'सेवा', 'मदत', 'लॉग इन']};

test('guest tab bar at 390 and hidden at 1366, three languages', async ({page}) => {
  for (const l of ['en', 'hi', 'mr'] as const) {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto('/' + l);
    const bar = page.locator('.tab-bar');
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('link')).toHaveText(tabs[l]);
    const box = (await bar.getByRole('link').first().boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({path: test.info().outputPath('guest-390-' + l + '.png')});
    expect(await axe(page)).toEqual([]);
    await page.setViewportSize({width: 1366, height: 860});
    await expect(bar).toBeHidden();
    await expect(page.getByRole('navigation', {name: /Main menu|मुख्य मेनू/})).toContainText(l === 'en' ? 'Find a professional' : l === 'hi' ? 'पेशेवर खोजें' : 'व्यावसायिक शोधा');
  }
});

test('customer tabs, sign-out confirm, three languages', async ({page}) => {
  await customer(page, 'profile');
  for (const l of ['en', 'hi', 'mr'] as const) {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto('/' + l + '/bookings');
    await expect(page.locator('.tab-bar .tab.active')).toHaveText(l === 'en' ? 'Bookings' : 'बुकिंग');
    await expect(page.locator('.filter-pills .pill').first()).toHaveText(l === 'en' ? 'All' : l === 'hi' ? 'सभी' : 'सर्व');
    await expect(page.getByRole('link', {name: /Log in|लॉग इन/})).toHaveCount(0);
    await expect(page.getByRole('status', {name: /Loading/})).toHaveCount(0, {timeout: 15000});
    await page.screenshot({path: test.info().outputPath('bookings-390-' + l + '.png'), fullPage: true});
    expect(await axe(page)).toEqual([]);
    await page.setViewportSize({width: 1366, height: 860});
    await page.locator('.user-menu .icon-btn').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.screenshot({path: test.info().outputPath('signout-1366-' + l + '.png')});
    await dialog.getByRole('button', {name: l === 'en' ? 'Stay signed in' : l === 'hi' ? 'साइन इन रहें' : 'साइन इन राहा'}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.user-name')).toBeVisible();
  }
});

test('professional tabs at 390', async ({page}) => {
  await demoLogin(page, 'suresh.pawar.demo@skillsetu.local', 'DemoWorker123!');
  await page.setViewportSize({width: 390, height: 844});
  for (const l of ['en', 'hi', 'mr'] as const) {
    await page.goto('/' + l + '/pro');
    await expect(page.locator('.tab-bar .tab')).toHaveCount(4);
    await expect(page.locator('.tab-bar .tab.active')).toHaveText(l === 'en' ? 'Today' : 'आज');
    await page.screenshot({path: test.info().outputPath('pro-390-' + l + '.png'), fullPage: true});
  }
});
