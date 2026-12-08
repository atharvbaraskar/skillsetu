import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('a symptom opens a relevant guide and the language switch preserves it', async ({page},info)=>{
  await page.goto('/en');
  await page.getByLabel('What needs fixing?').fill('kitchen tap leaking');
  await page.getByRole('button',{name:'Find a guide'}).click();
  await page.getByRole('status').getByRole('link',{name:'Plumbing'}).click();
  await expect(page).toHaveURL(/\/en\/services\/plumber$/);
  await page.getByRole('link',{name:'मराठी',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('lang','mr');
  await expect(page.getByRole('heading',{level:1})).toHaveText('नळकाम');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href',/\/mr\/services\/plumber$/);
  await page.goto('/en');
  await page.screenshot({path:info.outputPath('public-mobile.png'),fullPage:true});
  await page.setViewportSize({width:1440,height:960});
  await page.screenshot({path:info.outputPath('public-desktop.png'),fullPage:true});
});

test('pages have usable landmarks, contrast, titles and language at mobile width',async ({page})=>{
  for(const path of ['/en','/hi/services','/mr/services/carpenter','/en/privacy','/hi/help']){
    await page.goto(path);
    await expect(page.locator('main h1')).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    const {violations}=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
    expect(violations.map(v=>v.id+' '+v.nodes.map(n=>n.target))).toEqual([]);
  }
});

test('index, error and offline paths',async ({page,context,request})=>{
  const map=await request.get('/sitemap.xml');
  expect(map.ok()).toBeTruthy();
  const xml = await map.text();
  const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
  expect(new Set(locations).size).toBe(69);
  expect(locations).toContain('/mr/services/mason');
  for (const path of locations) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(await response.text(), path).toContain('<html lang="' + path.split('/')[1] + '"');
  }
  expect((await request.get('/en/unknown-path')).status()).toBe(404);
  expect((await request.get('/manifest.webmanifest')).ok()).toBeTruthy();
  await page.goto('/en');
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBeTruthy();
  await context.setOffline(true);
  await page.goto('/en/help');
  await expect(page.getByText('You’re offline. Reconnect and reload to read the guides.')).toBeVisible();
});

test('localized account forms expose both registration roles and password recovery', async ({page}) => {
  await page.goto('/en/account');
  await page.getByRole('button', {name:'Create account',exact:true}).click();
  await expect(page.getByLabel('Account type')).toHaveValue('customer');
  await page.getByLabel('Account type').selectOption('professional');
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await page.getByRole('button',{name:'Reset password',exact:true}).click();
  await expect(page.getByLabel('Six-digit code')).toBeVisible();
  await expect(page.getByRole('button',{name:'Send code'})).toBeVisible();
  await page.goto('/mr/account');
  await expect(page.getByRole('heading',{level:1})).toHaveText('तुमचे खाते');
  await expect(page.getByLabel('पासवर्ड')).toBeVisible();
});