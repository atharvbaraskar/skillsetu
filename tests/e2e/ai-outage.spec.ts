// Phase I AI-outage check on screen. Run it with the AI service stopped (it skips itself when the
// AI service answers): the Find page says automatic suggestions are unavailable, offers the
// trades for a manual choice, and matching still lists verified professionals.
import {expect, test} from '@playwright/test';

const AI = process.env.E2E_AI_ORIGIN ?? 'http://127.0.0.1:8100';

test('Find works by manual choice while the AI service is down', async ({page}) => {
  const up = await fetch(AI + '/health').then((r) => r.ok, () => false);
  test.skip(up, 'run with the AI service stopped');
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/en/find');
  await page.getByRole('textbox').first().fill('Water is leaking from the pipe under my kitchen sink');
  await page.getByRole('button', {name: /Find help|Find professionals|Search/}).first().click();
  await expect(page.getByText('Automatic suggestion is unavailable right now')).toBeVisible({timeout: 15000});
  await page.getByRole('button', {name: /Plumb/}).first().click();
  await expect(page.locator('.match-card').first()).toBeVisible({timeout: 15000});
});
