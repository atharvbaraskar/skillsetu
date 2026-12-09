import {expect, test} from '@playwright/test';

const card = '.ai-card';

test('“my water motor is not working” suggests plumbing first, electrical next, and asks the motor question', async ({page}, info) => {
  await page.goto('/en/find?q=' + encodeURIComponent('my water motor is not working'));
  const ai = page.locator(card);
  await expect(ai.getByRole('heading', {level: 2})).toHaveText('Plumbing');
  await expect(ai).toContainText('Is the motor humming or burnt (electrical), or running without lifting water (plumbing)?');
  const chips = ai.getByRole('group', {name: 'Likely trades'}).getByRole('button');
  await expect(chips).toHaveCount(3);
  await expect(chips.nth(0)).toHaveText('Plumbing');
  await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(chips.nth(1)).toHaveText('Electrical work');
  await expect(ai).toContainText('problem-lexicon-v2');
  await page.screenshot({path: info.outputPath('find-motor.png'), fullPage: true});

  // One tap switches to the electrical alternative.
  await chips.nth(1).click();
  await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.side-panel').getByRole('button', {name: 'Electrical work'})).toHaveAttribute('aria-pressed', 'true');
});

test('Hindi and Marathi motor sentences also lead with plumbing', async ({page}) => {
  for (const [locale, text, heading] of [['hi', 'मोटर नहीं चल रही', 'प्लंबिंग'], ['mr', 'पाण्याची मोटर चालत नाही', 'नळकाम']] as const) {
    await page.goto(`/${locale}/find?q=` + encodeURIComponent(text));
    await expect(page.locator(card).getByRole('heading', {level: 2})).toHaveText(heading);
    await expect(page.locator(card).getByRole('group').getByRole('button')).toHaveCount(3);
  }
});

test('gibberish is never a dead end: three trade chips and the full list', async ({page}, info) => {
  await page.goto('/en/find?q=' + encodeURIComponent('asdf qwerty zxcv'));
  const ai = page.locator(card);
  await expect(ai.getByRole('heading', {level: 2})).toHaveText('We need one more detail');
  await expect(ai).toContainText('Couldn’t decide? Choose the trade below.');
  const chips = ai.getByRole('group', {name: 'Likely trades'}).getByRole('button');
  await expect(chips).toHaveCount(3);
  await expect(page.locator('.side-panel .trade-chips button')).toHaveCount(8);
  await page.screenshot({path: info.outputPath('find-gibberish.png'), fullPage: true});
  await chips.nth(1).click();
  await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.match-card, .empty-state').first()).toBeVisible();
});

test('opening the site on localhost moves to 127.0.0.1 during local development', async ({page}) => {
  await page.goto('http://localhost:3000/en/find');
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:3000\/en\/find$/);
});
