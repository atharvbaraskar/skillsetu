// Phase C1: trust-v1. The public trust page of a demo professional in en/hi/mr at 390 and
// 1366 px (axe clean, "not a government certificate", public facts only, no private counts),
// the link from the profile, and the professional's own breakdown on the dashboard.
// Read-only: no booking or review is created.
import {expect, test, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {API, demoLogin} from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const axe = async (page: Page) => (await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id + ':' + v.nodes.map((n) => n.html.slice(0, 160)).join(' | '));

async function meena(page: Page) {
  const r = await page.request.get(`${API}/api/v1/auth/market/professionals`, {headers: {Origin: 'http://127.0.0.1:3000', 'X-SkillSetu-Request': '1'}});
  const pros = (await r.json()).professionals as {id: string; name: string}[];
  const m = pros.find((p) => p.name === 'Meena Shinde');
  expect(m, 'demo painter is listed').toBeTruthy();
  return m!.id;
}

test('public trust page: score, factors and verified facts in three languages', async ({page}) => {
  const id = await meena(page);
  const pub = await (await page.request.get(`${API}/api/v1/auth/market/professionals/${id}/trust`, {headers: {Origin: 'http://127.0.0.1:3000', 'X-SkillSetu-Request': '1'}})).json();
  expect(JSON.stringify(pub)).not.toMatch(/upheld|commitments|sentiments/);

  await page.setViewportSize({width: 1366, height: 900});
  await page.goto(`/en/professionals/${id}`);
  await page.getByRole('link', {name: /Trust score \d+\/100/}).click();
  await expect(page).toHaveURL(new RegExp(`/en/professionals/${id}/trust$`));
  await expect(page.getByRole('heading', {level: 1, name: 'Meena Shinde'})).toBeVisible();
  await expect(page.getByRole('img', {name: `Trust score ${pub.score} out of 100`})).toBeVisible();
  await expect(page.getByText('This is not a government certificate')).toBeVisible();
  await expect(page.locator('.trust-factors li')).toHaveCount(6);
  await expect(page.getByText('Tone of review comments (estimate)')).toBeVisible();
  await expect(page.getByText(`${pub.facts.jobsDone}`, {exact: true})).toBeVisible();
  expect(await axe(page)).toEqual([]);

  for (const [locale, heading] of [['hi', 'सत्यापित तथ्य'], ['mr', 'सत्यापित तथ्ये']] as const) {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto(`/${locale}/professionals/${id}/trust`);
    await expect(page.getByRole('heading', {level: 2, name: heading})).toBeVisible();
    await expect(page.locator('.trust-factors li')).toHaveCount(6);
    expect(await axe(page)).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
  await page.goto('/en/professionals/00000000-0000-4000-8000-000000000000/trust');
  await expect(page.getByRole('heading', {name: 'This professional is not listed'})).toBeVisible();
});

test('professional dashboard shows the trust breakdown and links the public page', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await demoLogin(page, 'meena.shinde.demo@skillsetu.local', 'DemoWorker123!');
  await page.goto('/mr/pro');
  const panel = page.locator('.trust-panel');
  await expect(panel.getByRole('heading', {level: 2, name: 'तुमचे विश्वास गुण'})).toBeVisible();
  await expect(panel.locator('.trust-factors li')).toHaveCount(6);
  await expect(panel.getByRole('heading', {level: 3, name: 'इतिहास'})).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await panel.getByRole('link', {name: /सार्वजनिक विश्वास पान/}).click();
  await expect(page).toHaveURL(/\/mr\/professionals\/[0-9a-f-]{36}\/trust$/);
});
