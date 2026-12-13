import {expect, test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

// Phase Q2: price card on a service page (en/hi/mr, 1366 and 390 px, axe) and the staff
// catalogue editor. The staff part only opens and cancels forms; it changes no data.
const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const words = {
  en: {heading: 'Price card', job: 'Tap replacement', visit: 'Visit and inspection charge', fee: 'Platform fee ₹0'},
  hi: {heading: 'कीमत सूची', job: 'नल बदलना', visit: 'विज़िट और जाँच शुल्क', fee: 'प्लेटफ़ॉर्म शुल्क ₹0'},
  mr: {heading: 'दरपत्रक', job: 'नळ बदलणे', visit: 'भेट आणि तपासणी शुल्क', fee: 'प्लॅटफॉर्म शुल्क ₹0'},
};

test('service page shows the price card in three languages at desktop and phone width', async ({page}, info) => {
  for (const l of ['en', 'hi', 'mr'] as const) {
    for (const width of [1366, 390]) {
      await page.setViewportSize({width, height: width > 500 ? 860 : 844});
      await page.goto(`/${l}/services/plumber`);
      const card = page.locator('.price-card');
      await expect(card.getByRole('heading', {name: words[l].heading})).toBeVisible();
      await expect(card).toContainText(words[l].job);
      await expect(card).toContainText(words[l].visit);
      await expect(card).toContainText('₹149–₹349');
      await expect(card).toContainText(words[l].fee);
      await expect(card.locator('.fine-print')).toBeVisible();
      const violations = (await new AxeBuilder({page}).withTags(TAGS).analyze()).violations;
      expect(violations.map((v) => v.id)).toEqual([]);
      await page.screenshot({path: info.outputPath(`price-card-${l}-${width}.png`), fullPage: true});
    }
  }
});

test('staff catalogue editor lists bands, price cards and rules; forms need a reason', async ({browser}, info) => {
  test.skip(!existsSync('.env'), 'needs the local demo staff seed');
  const staff = await (await browser.newContext({viewport: {width: 1366, height: 900}})).newPage();
  await staff.goto(STAFF_URL);
  let code = '';
  for (let i = 0; i < 3 && !code; i++) {
    const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/demo-staff-code.ps1'], {encoding: 'utf8'});
    const m = out.match(/^(\d{6})\s+\(valid for about (\d+)/m);
    if (m && Number(m[2]) >= 8) code = m[1]!;
    else await staff.waitForTimeout(9000);
  }
  await staff.getByLabel('Email address').fill('admin.demo@skillsetu.local');
  await staff.getByLabel('Password').fill('DemoAdminPass2026!');
  await staff.getByLabel('Authenticator code').fill(code);
  await staff.getByRole('button', {name: 'Sign in'}).click();
  await staff.getByRole('navigation', {name: 'Staff menu'}).getByRole('button', {name: 'Catalogue'}).click();
  await expect(staff.getByRole('heading', {level: 1, name: 'Services, prices and rules'})).toBeVisible();
  const plumber = staff.locator('section', {has: staff.getByRole('heading', {name: 'Plumbing'})});
  await expect(plumber).toContainText('Visit charge ₹149–₹349');
  await expect(plumber).toContainText('Tap replacement');
  await expect(staff.getByRole('heading', {name: 'Rule settings'})).toBeVisible();
  await expect(staff.getByText('Offer window, as soon as possible')).toBeVisible();
  expect((await new AxeBuilder({page: staff}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await staff.screenshot({path: info.outputPath('staff-catalogue.png'), fullPage: true});

  // The band form will not submit without a reason; closing it changes nothing.
  await plumber.getByRole('button', {name: 'Edit band'}).click();
  const dialog = staff.getByRole('dialog');
  await expect(dialog.getByLabel('Reason (recorded)')).toHaveJSProperty('required', true);
  await dialog.getByRole('button', {name: 'Save band'}).click();
  await expect(dialog).toBeVisible();
  expect(await dialog.getByLabel('Reason (recorded)').evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await staff.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(plumber).toContainText('Visit charge ₹149–₹349');
});
