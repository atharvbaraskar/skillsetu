import {expect, test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

// Phase D: AI-02 staff video review. Needs the local demo staff seed, private storage
// (docker start skillsetu_v2-storage-1) and the SYNTHETIC video applications
// (scripts/run-api-host.ps1 -SeedVideo), analysed by the running API and AI service.
// It saves one rubric review on a synthetic applicant; it never decides a case.
const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test('staff video review: advisory finding, timestamped moments, rubric review; 1366 and 390 px', async ({browser}, info) => {
  test.skip(!existsSync('.env'), 'needs the local demo staff seed');
  const context = await browser.newContext({viewport: {width: 1366, height: 900}});
  const staff = await context.newPage();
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
  await staff.getByRole('navigation', {name: 'Staff menu'}).getByRole('button', {name: 'Verification'}).click();

  // The re-uploaded footage is suspicious and is listed before ordinary cases.
  const copy = staff.locator('.admin-row', {hasText: 'Synthetic applicant V0003'});
  await expect(copy.getByText('Suspicious: check first')).toBeVisible();
  await copy.getByRole('button', {name: /Review/}).click();
  await expect(staff.getByText(/AI-02 · video-v\d · advisory, does not judge skill/)).toBeVisible();
  await expect(staff.getByText('Suspicious anomaly').first()).toBeVisible();
  await staff.getByRole('button', {name: 'Watch and mark the rubric'}).click();

  const dialog = staff.getByRole('dialog');
  await expect(dialog.getByText('Same footage or scene in other applications')).toBeVisible();
  await expect(dialog.getByText(/Trade compatibility: not assessed/)).toBeVisible();
  const video = dialog.locator('video');
  await expect(video).toBeVisible();
  // The clip decodes in the browser (VP9 in MP4) and a moment jumps to its timestamp.
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), {timeout: 15000}).toBeGreaterThanOrEqual(1);
  const moment = dialog.locator('.moment-activity').first();
  const at = await moment.locator('.moment-time').textContent();
  const [mm, ss] = (at ?? '0:00').split(':').map(Number);
  await moment.click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => Math.floor(v.currentTime))).toBeGreaterThanOrEqual(mm! * 60 + ss!);
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  expect((await new AxeBuilder({page: staff}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await staff.screenshot({path: info.outputPath('video-review-1366.png'), fullPage: true});

  // Every rubric item must be marked and a note given; the review is kept with the reviewer's name.
  await dialog.getByRole('button', {name: 'Save rubric review'}).click();
  await expect(dialog.getByText(/Mark every item \(10 left\)/)).toBeVisible();
  const selects = dialog.locator('.rubric-item select');
  const count = await selects.count();
  expect(count).toBe(10);
  for (let i = 0; i < count; i++) await selects.nth(i).selectOption(i === count - 1 ? 'not_met' : i === 4 ? 'unclear' : 'met');
  const note = `E2E check ${Date.now()}: footage matches another synthetic applicant`;
  await dialog.getByLabel('Note (required, kept with your marks)').fill(note);
  await dialog.getByRole('button', {name: 'Save rubric review'}).click();
  await expect(staff.getByText('Rubric review saved. Record the skill decision in the case.')).toBeVisible();
  await expect(dialog.getByText(note, {exact: false})).toBeVisible();

  // Phone width: player, moments and rubric stack in one column.
  await staff.setViewportSize({width: 390, height: 844});
  await expect(video).toBeVisible();
  expect((await new AxeBuilder({page: staff}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await staff.screenshot({path: info.outputPath('video-review-390.png'), fullPage: true});
  await staff.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  // The case page itself does not scroll sideways at phone width.
  expect(await staff.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await context.close();
});
