import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import localities from '../../apps/web/content/localities.json' with {type: 'json'};
import trades from '../../apps/web/content/trades.json' with {type: 'json'};

test('a described problem opens matching, and trade guides switch language', async ({page},info)=>{
  await page.goto('/en');
  // Role queries skip React's hidden streaming copy of the page that exists for a moment during load.
  await page.getByRole('textbox',{name:'Describe your problem'}).fill('kitchen tap leaking');
  await page.getByRole('button',{name:'Find help'}).click();
  await expect(page).toHaveURL(/\/en\/find\?q=kitchen/);
  await expect(page.getByRole('textbox',{name:'Describe your problem'})).toHaveValue('kitchen tap leaking');
  await page.goto('/en/services/plumber');
  await page.getByRole('button',{name:'Toggle navigation'}).click();
  await page.getByRole('link',{name:'मरा',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('lang','mr');
  await expect(page.getByRole('heading',{level:1})).toHaveText('नळकाम');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href',/\/mr\/services\/plumber$/);
  await page.goto('/en');
  await page.screenshot({path:info.outputPath('public-mobile.png'),fullPage:true});
  await page.setViewportSize({width:1440,height:960});
  await page.screenshot({path:info.outputPath('public-desktop.png'),fullPage:true});
});

test('pages have usable landmarks, contrast, titles and language at mobile width',async ({context})=>{
  test.setTimeout(120_000); // eleven pages, each with a full axe scan
  for(const path of ['/en','/hi/services','/mr/services/carpenter','/en/privacy','/hi/help','/en/find','/en/account','/en/how-it-works','/en/professionals','/hi/find','/mr/account']){
    // A fresh tab per page keeps browser memory flat on low-RAM machines.
    const page = await context.newPage();
    try {
      await page.goto(path);
      await expect(page.locator('main h1')).toHaveCount(1);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
      const {violations}=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
      expect(violations.map(v=>path+' '+v.id+' '+v.nodes.map(n=>n.target))).toEqual([]);
    } finally {
      await page.close();
    }
  }
});

test('index, error and offline paths',async ({page,context,request})=>{
  const map=await request.get('/sitemap.xml');
  expect(map.ok()).toBeTruthy();
  const xml = await map.text();
  const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
  // 36 top-level pages per language, and every Pune locality with and without each trade.
  const areaPages = locations.filter(path => path.includes('/pune/'));
  expect(new Set(locations).size).toBe(locations.length);
  expect(locations.length - areaPages.length).toBe(3 * 36);
  expect(areaPages.length).toBe(3 * localities.length * (1 + trades.length));
  expect(locations).toContain('/mr/services/mason');
  // Every top-level page, and a sample of the area pages (they share two templates).
  for (const path of [...locations.filter(path => !path.includes('/pune/')), ...areaPages.filter((_, i) => i % 50 === 0)]) {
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

test('account page offers both roles, verification and password recovery', async ({page}) => {
  await page.goto('/en/account');
  await page.getByRole('tab', {name:'Create account'}).click();
  await expect(page.getByRole('button',{name:'Customer'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Professional'}).click();
  await expect(page.getByRole('button',{name:'Professional'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await page.getByRole('tab', {name:'Log in'}).click();
  await page.getByRole('button',{name:'Forgot password?'}).click();
  await expect(page.getByRole('button',{name:'Send reset code'})).toBeVisible();
  await page.goto('/mr/account');
  await expect(page.getByRole('heading',{level:1})).toHaveText('पुन्हा स्वागत आहे.');
  await expect(page.getByLabel('पासवर्ड')).toBeVisible();
});

test('staff entry is not linked from the public site', async ({page}) => {
  await page.goto('/en');
  expect(await page.locator('a[href*="5174"]').count()).toBe(0);
});
