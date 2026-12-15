import {expect, test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

// Phase C3: AI-04 fraud console. Needs the local demo staff seed and the SYNTHETIC demo
// scenarios (node scripts/make_fraud_scenarios.mjs --set demo, applied to the dev database).
// It adds one note to a synthetic signal; it never dismisses, resolves or changes an account.
const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test('staff fraud console: queue by severity, evidence, reasoned note, rules; 1366 and 390 px', async ({browser}, info) => {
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
  await staff.getByRole('navigation', {name: 'Staff menu'}).getByRole('button', {name: 'Fraud signals'}).click();
  await expect(staff.getByRole('heading', {level: 1, name: 'Fraud signals'})).toBeVisible();
  await expect(staff.getByText('Nothing is suspended or penalised automatically')).toBeVisible();

  // The super-admin can run the rules now; the synthetic demo data gives open signals.
  await staff.getByRole('button', {name: 'Run rules now'}).click();
  await expect(staff.getByText(/Rules ran: \d+ patterns found/)).toBeVisible();
  const rows = staff.locator('.table-panel').first().locator('.admin-row');
  await expect(rows.first()).toBeVisible();
  // Escalated first, then high before medium.
  const severities = await rows.locator('.severity-chip').allTextContents();
  const rank = (s: string) => (s === 'High' ? 0 : s === 'Medium' ? 1 : 2);
  const statuses = await rows.locator('.status-badge').allTextContents();
  const escalated = statuses.filter((s) => s === 'Escalated').length;
  const rest = severities.slice(escalated).map(rank);
  expect(rest).toEqual([...rest].sort((a, b) => a - b));
  await expect(staff.getByRole('heading', {name: 'Rules and thresholds'})).toBeVisible();
  await expect(staff.getByText('Urgent-booking burst').first()).toBeVisible();
  expect((await new AxeBuilder({page: staff}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await staff.screenshot({path: info.outputPath('fraud-queue-1366.png'), fullPage: true});

  // Open a synthetic signal: evidence and an advisory notice; recording needs an action and a reason.
  await rows.filter({hasText: 'Synthetic'}).first().getByRole('button', {name: /^Open signal/}).click();
  const dialog = staff.getByRole('dialog');
  await expect(dialog.getByText('Advisory: a pattern in recorded events, not a finding of fraud.')).toBeVisible();
  await expect(dialog.getByRole('heading', {name: 'Action history'})).toBeVisible();
  const record = dialog.getByRole('button', {name: 'Record action'});
  await expect(record).toBeDisabled();
  await dialog.getByLabel('Action').selectOption('note');
  await expect(record).toBeDisabled();
  const note = `E2E check ${Date.now()}: reviewed the evidence list (synthetic data)`;
  await dialog.getByLabel('Your reason (kept in the history)').fill(note);
  await expect(record).toBeEnabled();
  expect((await new AxeBuilder({page: staff}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await record.click();
  await expect(staff.getByText('Note added.')).toBeVisible();
  await expect(dialog.getByText(note)).toBeVisible();
  await staff.screenshot({path: info.outputPath('fraud-signal-1366.png'), fullPage: true});
  await staff.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Phone width: the queue stays usable.
  await staff.setViewportSize({width: 390, height: 844});
  await expect(rows.first()).toBeVisible();
  expect((await new AxeBuilder({page: staff}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await staff.screenshot({path: info.outputPath('fraud-queue-390.png'), fullPage: true});
  await context.close();
});
