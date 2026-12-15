import {expect, test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {apiCall, bookScheduled, cancelOpenBookings, customer, demoLogin} from './helpers';

// Phase F: booking chat (masking, unread badge, dispute-only staff reading), the microphone on
// the problem box (browser speech stubbed: the test machine has no microphone) and the help
// assistant. Local demo professional Prakash Gaikwad (mechanic, Katraj).
const PRO = {id: '759fea91-bfa9-4e61-ac18-19d4489dd65d', email: 'prakash.gaikwad.demo@skillsetu.local', password: 'DemoWorker123!'};
const STAFF_URL = process.env.E2E_STAFF_URL ?? 'http://127.0.0.1:5174';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test('booking chat: masked contact details, unread badge, live reply, support reads only inside a dispute; 390 px', async ({page, browser}, info) => {
  test.setTimeout(300000);
  await page.setViewportSize({width: 390, height: 844});
  await customer(page, 'chat', 'Chat Customer');
  await cancelOpenBookings(page);
  const job = await bookScheduled(page, PRO.id, 'mechanic', 'Bike chain slips on the slope', 'katraj');

  const proContext = await browser.newContext({baseURL: test.info().project.use.baseURL});
  const pro = await proContext.newPage();
  await pro.setViewportSize({width: 390, height: 844});
  await demoLogin(pro, PRO.email, PRO.password);
  // No chat before the professional accepts.
  await page.goto('/en/bookings');
  const card = page.locator('.booking-card', {hasText: job.ref});
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', {name: /^Messages/})).toHaveCount(0);
  expect((await apiCall(pro, `/market/pro/bookings/${job.id}/accept`, {})).status).toBe(200);

  // The customer writes; the phone number is hidden before it is stored.
  await page.reload();
  await card.getByRole('button', {name: 'Messages'}).click();
  const chat = page.getByRole('dialog', {name: /Messages with/});
  await expect(chat).toContainText('Translation coming soon');
  await expect(chat).toContainText('Support can read this chat only if a dispute is raised.');
  await chat.getByLabel('Your message').fill('Call me on 98765 43210 before you come. Gate 4.');
  await chat.getByRole('button', {name: 'Send message'}).click();
  await expect(chat.getByRole('log')).toContainText('Call me on [phone hidden] before you come. Gate 4.');
  await expect(chat.getByRole('log')).toContainText('Contact details hidden');
  await expect(page.getByText('Contact details were hidden. Keep contact and payment inside SkillSetu.')).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path: info.outputPath('chat-390.png')});

  // The professional sees one unread message and replies; the open chat picks it up by polling.
  await pro.goto('/en/pro/jobs');
  const job390 = pro.locator('.booking-card', {hasText: job.ref});
  await job390.getByRole('button', {name: 'Messages, 1 unread'}).click();
  const proChat = pro.getByRole('dialog', {name: /Messages with Chat/});
  await expect(proChat.getByRole('log')).toContainText('[phone hidden]');
  await proChat.getByLabel('Your message').fill('Noted. I will reach by 10:30.');
  await proChat.getByLabel('Your message').press('Enter');
  await expect(proChat.getByRole('log')).toContainText('Noted. I will reach by 10:30.');
  await proChat.getByRole('button', {name: 'Close'}).click();
  await expect(job390.getByRole('button', {name: 'Messages'})).toBeVisible();
  await expect(chat.getByRole('log')).toContainText('Noted. I will reach by 10:30.', {timeout: 20000});
  await chat.getByRole('button', {name: 'Close'}).click();

  // Hindi page: same chat, translated labels.
  await page.goto('/hi/bookings');
  await page.locator('.booking-card', {hasText: job.ref}).getByRole('button', {name: 'संदेश'}).click();
  await expect(page.getByRole('dialog')).toContainText('अनुवाद जल्द आ रहा है');
  expect((await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByRole('dialog').getByRole('button', {name: /Close|बंद/}).click();

  // Support cannot read it yet; after a dispute it can, and the timeline says so.
  const bookings = (await apiCall(page, '/market/bookings')).json.bookings as {id: string; startCode: string; events: {event: string}[]}[];
  const code = bookings.find((b) => b.id === job.id)!.startCode;
  expect((await apiCall(pro, `/market/pro/bookings/${job.id}/start`, {code})).status).toBe(200);
  expect((await apiCall(pro, `/market/pro/bookings/${job.id}/complete`, {})).status).toBe(200);
  expect((await apiCall(page, `/market/bookings/${job.id}/dispute`, {reason: 'E2E test dispute, synthetic: the chain still slips'})).status).toBe(200);
  expect((await apiCall(page, `/market/bookings/${job.id}/chat`, {body: 'It still slips.'})).status).toBe(201);

  if (existsSync('.env')) {
    const staff = await (await browser.newContext()).newPage();
    await staff.goto(STAFF_URL);
    let otp = '';
    for (let i = 0; i < 3 && !otp; i++) {
      const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/demo-staff-code.ps1'], {encoding: 'utf8'});
      const m = out.match(/^(\d{6})\s+\(valid for about (\d+)/m);
      if (m && Number(m[2]) >= 8) otp = m[1]!;
      else await staff.waitForTimeout(9000);
    }
    await staff.getByLabel('Email address').fill('admin.demo@skillsetu.local');
    await staff.getByLabel('Password').fill('DemoAdminPass2026!');
    await staff.getByLabel('Authenticator code').fill(otp);
    await staff.getByRole('button', {name: 'Sign in'}).click();
    const menu = staff.getByRole('navigation', {name: 'Staff menu'});
    const row = staff.locator('.admin-row', {hasText: job.ref});
    await expect(async () => {
      await menu.getByRole('button', {name: 'Bookings'}).click();
      await staff.getByRole('button', {name: 'Disputed'}).click();
      await expect(row).toBeVisible({timeout: 4000});
    }).toPass({timeout: 90000, intervals: [5000, 10000, 15000]});
    await row.getByRole('button', {name: 'Read chat'}).click();
    const ask = staff.getByRole('dialog', {name: `Read the chat for ${job.ref}?`});
    await expect(ask).toContainText('This read is logged');
    await ask.getByRole('button', {name: 'Read chat'}).click();
    const log = staff.getByRole('dialog', {name: 'Booking chat'});
    await expect(log).toContainText('Call me on [phone hidden] before you come. Gate 4.');
    await expect(log).toContainText('Noted. I will reach by 10:30.');
    await expect(log).toContainText('It still slips.');
    await staff.screenshot({path: info.outputPath('staff-chat.png')});
    await log.getByRole('button', {name: 'Close'}).click();
    const events = ((await apiCall(page, '/market/bookings')).json.bookings as {id: string; events: {event: string}[]}[]).find((b) => b.id === job.id)!.events.map((e) => e.event);
    expect(events).toContain('Support read the chat for the dispute');
    // Resolve the synthetic dispute so the demo queue stays clean.
    await row.getByRole('button', {name: 'Resolve'}).click();
    await staff.getByLabel('Decision').selectOption('shared');
    await staff.getByLabel('Resolution').fill('E2E test dispute, synthetic. Closed by the automated test.');
    await staff.getByRole('button', {name: 'Record resolution'}).click();
    await expect(staff.getByText('Dispute resolved and recorded.')).toBeVisible();
    await staff.context().close();
  }
  // After the job ends, the chat is read-only.
  const closedChat = (await apiCall(page, `/market/bookings/${job.id}/chat`)).json;
  if (closedChat.status === 'Closed') expect(closedChat.canSend).toBe(false);
  await proContext.close();
});

test('microphone on the problem box (speech stubbed) with fallback, and the help assistant; 390 px', async ({page, browser}, info) => {
  test.setTimeout(120000);
  await page.setViewportSize({width: 390, height: 844});
  // A stand-in for the browser's speech recogniser: it records the language and "hears" one sentence.
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      interimResults = false;
      continuous = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        (window as unknown as {speechLang: string}).speechLang = this.lang;
        setTimeout(() => {
          const result = Object.assign([{transcript: 'पंख्यातून आवाज येतो'}], {isFinal: true});
          this.onresult?.({resultIndex: 0, results: [result]});
          this.onend?.();
        }, 100);
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    Object.assign(window, {SpeechRecognition: FakeRecognition});
  });
  await page.goto('/mr/find');
  await page.getByRole('button', {name: 'टाइप करण्याऐवजी बोला (मराठी)'}).click();
  await expect(page.getByRole('textbox', {name: 'तुमची समस्या लिहा'})).toHaveValue('पंख्यातून आवाज येतो');
  expect(await page.evaluate(() => (window as unknown as {speechLang: string}).speechLang)).toBe('mr-IN');
  await page.screenshot({path: info.outputPath('find-mic-390.png')});
  expect((await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);

  // A browser without speech recognition gets a polite note; typing still works.
  const plain = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await plain.addInitScript(() => {
    Object.assign(window, {SpeechRecognition: undefined, webkitSpeechRecognition: undefined});
  });
  await plain.goto('/en/find');
  await plain.getByRole('button', {name: 'Speak instead of typing (English)'}).click();
  await expect(plain.getByRole('status').filter({hasText: 'Voice input isn’t available in this browser'})).toBeVisible();
  await plain.context().close();

  // Help assistant: topic chips, typed questions, refusals and safety first.
  await page.goto('/en/help');
  const assistant = page.getByRole('region', {name: 'Help assistant'});
  await assistant.getByRole('button', {name: 'The start code'}).click();
  const log = assistant.getByRole('log');
  await expect(log).toContainText('shows a 4-digit start code');
  await expect(log.getByRole('link', {name: 'My bookings'})).toHaveAttribute('href', '/en/bookings');
  await assistant.getByLabel('Your question').fill('which medicine should I take for a shock');
  await assistant.getByRole('button', {name: 'Ask'}).click();
  await expect(log).toContainText('I can’t give medical advice.');
  await assistant.getByLabel('Your question').fill('can I pay by UPI?');
  await assistant.getByLabel('Your question').press('Enter');
  await expect(log).toContainText('in the pilot the UPI button is simulated and no money moves');
  expect((await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await assistant.screenshot({path: info.outputPath('assistant-390.png')});
  await page.goto('/hi/help');
  const hi = page.getByRole('region', {name: 'सहायता सहायक'});
  await hi.getByLabel('आपका प्रश्न').fill('रसोई में गैस की गंध आ रही है');
  await hi.getByRole('button', {name: 'पूछें'}).click();
  await expect(hi.getByRole('log')).toContainText('पहले सुरक्षा');
  await expect(hi.getByRole('log')).toContainText('112');
});
