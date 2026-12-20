// The signed-in header at desktop and tablet widths: the logo, area chip, menu, language switch and account
// never overlap or spill out, in all three languages. A long area name used to slide under "Find a professional"
// (it needs about 1,290 px but the header is 1,240 px wide). Paced to stay inside the 120-per-minute account limit.
import {expect, test} from '@playwright/test';
import {demoLogin} from './helpers';

test('signed-in header items never overlap (770–1920 px, en/hi/mr)', async ({page}) => {
  test.setTimeout(180000);
  await demoLogin(page, 'history.demo@skillsetu.local', 'DemoHistory123!');
  await page.addInitScript(() => localStorage.setItem('skillsetu.locality', JSON.stringify({slug: 'sadashiv-peth', name: 'Sadashiv Peth'})));
  const problems: string[] = [];
  for (const locale of ['en', 'hi', 'mr']) {
    for (const width of [770, 1000, 1100, 1180, 1280, 1366, 1920]) {
      await page.setViewportSize({width, height: 800});
      await page.goto(`/${locale}/services`);
      await expect(page.locator('.topbar .user-avatar')).toBeVisible();
      const found = await page.evaluate(() => {
        const inner = document.querySelector('.topbar .nav-inner')!.getBoundingClientRect();
        const items = ['.brand', '.location-desktop', '.nav-links > a', '.nav-links > .lang-switch', '.nav-actions > *']
          .flatMap((s) => [...document.querySelectorAll<HTMLElement>('.topbar ' + s)])
          .filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0)
          .map((e) => ({name: e.className.split(' ')[0] + ' "' + (e.textContent ?? '').trim().slice(0, 20) + '"', box: e.getBoundingClientRect()}));
        const out: string[] = [];
        items.forEach((it, i) => {
          if (i > 0 && it.box.left < items[i - 1].box.right - 0.5) out.push(`${items[i - 1].name} overlaps ${it.name}`);
          if (it.box.right > inner.right + 0.5 || it.box.left < inner.left - 0.5) out.push(`${it.name} spills out of the header`);
        });
        // The area chip is always shown somewhere: beside the logo or, on narrower screens, on its own row.
        const chips = [...document.querySelectorAll<HTMLElement>('.topbar .location-button')].filter((e) => e.getBoundingClientRect().width > 0);
        if (chips.length !== 1) out.push(`${chips.length} area chips visible`);
        if (document.documentElement.scrollWidth > window.innerWidth) out.push('the page scrolls sideways');
        return out;
      });
      problems.push(...found.map((p) => `${locale} ${width}px: ${p}`));
    }
  }
  expect(problems).toEqual([]);
});
