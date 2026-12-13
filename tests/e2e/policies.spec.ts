// Phase Q5 on screen: the cancel dialog states the visit charge after "On my way" and the
// charge can be paid; cash recorded by the professional and confirmed by the customer; a low
// rating needs a reason and can be edited; rework request and reply; the professional's
// private rating of the visit. Time-based rules (lateness, no-show, auto-confirm after 24 h)
// are covered with a fake clock in services/api/test/policies.integration.ts.
// Uses the demo painter Meena Shinde and a throwaway customer. Jobs made here are synthetic
// and use the address "E2E test address, not a real home".
import {expect, test, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {apiCall, bookScheduled, cancelOpenBookings, customer, demoLogin} from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const axe = async (page: Page) => (await new AxeBuilder({page}).withTags(TAGS).analyze()).violations.map((v) => v.id + ':' + v.nodes.map((n) => n.html.slice(0, 160)).join(' | '));
const PAINTER = {email: 'meena.shinde.demo@skillsetu.local', password: 'DemoWorker123!'};

async function painterId(page: Page) {
  const r = await apiCall(page, '/market/professionals?trade=painter');
  return (r.json.professionals ?? r.json.results).find((p: {name: string}) => p.name === 'Meena Shinde').id as string;
}

test('cancelling after "On my way" shows the visit charge, which can then be paid', async ({page, browser}) => {
  test.setTimeout(150000);
  await customer(page, 'policy', 'Policy Customer');
  await cancelOpenBookings(page);
  const id = await painterId(page);
  const b = await bookScheduled(page, id, 'painter', 'Bedroom wall needs repainting', 'hadapsar');
  const pro = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await demoLogin(pro, PAINTER.email, PAINTER.password);
  expect((await apiCall(pro, `/market/pro/bookings/${b.id}/accept`, {})).status).toBe(200);
  expect((await apiCall(pro, `/market/pro/bookings/${b.id}/on-the-way`, {})).status).toBe(200);

  // Hindi at 390 px: the dialog names the charge before anything happens.
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/hi/bookings');
  let card = page.locator('.booking-card', {hasText: b.ref});
  await card.getByRole('button', {name: 'रद्द करें'}).click();
  await expect(page.getByRole('dialog')).toContainText('विज़िट शुल्क लगेगा');
  expect(await axe(page)).toEqual([]);
  await page.getByRole('dialog').getByRole('button', {name: 'बुकिंग रखें'}).click();

  await page.setViewportSize({width: 1366, height: 900});
  await page.goto('/en/bookings');
  card = page.locator('.booking-card', {hasText: b.ref});
  await card.getByRole('button', {name: 'Cancel', exact: true}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('the visit charge of ₹');
  await dialog.getByRole('button', {name: /^Cancel and pay ₹/}).click();
  await expect(card).toContainText('Visit charge due');
  await card.getByRole('button', {name: 'Pay with UPI (demo)'}).click();
  await expect(card).toContainText('Visit charge paid');
  expect(await axe(page)).toEqual([]);
  await pro.context().close();
});

test('cash recorded and confirmed, a low rating needs a reason, rework is asked and answered, the visit is rated privately', async ({page, browser}) => {
  test.setTimeout(180000);
  await customer(page, 'policy', 'Policy Customer');
  await cancelOpenBookings(page);
  const id = await painterId(page);
  const b = await bookScheduled(page, id, 'painter', 'Balcony railing needs a fresh coat', 'hadapsar');
  const pro = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await demoLogin(pro, PAINTER.email, PAINTER.password);
  await apiCall(pro, `/market/pro/bookings/${b.id}/accept`, {});
  const code = (await apiCall(page, '/market/bookings')).json.bookings.find((x: {id: string}) => x.id === b.id).startCode;
  expect((await apiCall(pro, `/market/pro/bookings/${b.id}/start`, {code})).status).toBe(200);
  expect((await apiCall(pro, `/market/pro/bookings/${b.id}/complete`, {})).status).toBe(200);

  // The professional records cash on screen.
  await pro.setViewportSize({width: 390, height: 844});
  await pro.goto('/en/pro/jobs');
  const job = pro.locator('.booking-card', {hasText: b.ref});
  await job.getByRole('button', {name: 'Cash received'}).click();
  await pro.getByRole('dialog').getByRole('button', {name: 'Yes, I received cash'}).click();
  await expect(job).toContainText('Cash recorded. Waiting for the customer to confirm');

  // The customer sees it, confirms with "I paid cash", and the job closes.
  await page.goto('/en/bookings');
  const card = page.locator('.booking-card', {hasText: b.ref});
  await expect(card).toContainText('The professional recorded cash received');
  await expect(card).toContainText('Pay or raise a dispute by');
  expect(await axe(page)).toEqual([]);
  await card.getByRole('button', {name: 'I paid cash'}).click();
  await expect(card.locator('.status-badge').first()).toHaveText('Closed');

  // A 2-star review needs a reason; it can then be edited within 48 hours.
  await card.getByRole('button', {name: 'Leave review'}).click();
  let review = page.getByRole('dialog', {name: 'How did it go?'});
  await review.getByRole('radio', {name: '2 stars'}).click();
  await review.getByRole('button', {name: 'Submit review'}).click();
  await expect(review.getByRole('alert')).toContainText('pick a reason');
  await review.getByRole('button', {name: 'Late'}).click();
  expect(await axe(page)).toEqual([]);
  await review.getByRole('button', {name: 'Submit review'}).click();
  await expect(review).toBeHidden();
  await card.getByRole('button', {name: 'Edit review'}).click();
  review = page.getByRole('dialog', {name: 'Edit your review'});
  await review.getByRole('radio', {name: '4 stars'}).click();
  await review.getByRole('button', {name: 'Save changes'}).click();
  await expect(review).toBeHidden();
  await expect(card).toContainText('4/5');

  // Rework: asked once by the customer, answered by the professional.
  await card.getByRole('button', {name: 'Request rework'}).click();
  const rework = page.getByRole('dialog', {name: 'Request rework'});
  await rework.getByLabel('What is wrong now?').fill('Paint is peeling near the corner (E2E test)');
  await rework.getByRole('button', {name: 'Send request'}).click();
  await expect(card).toContainText('Rework requested: waiting for the professional');
  await expect(card.getByRole('button', {name: 'Request rework'})).toHaveCount(0);

  await pro.goto('/en/pro/jobs');
  await job.getByRole('button', {name: 'Answer rework request'}).click();
  const answer = pro.getByRole('dialog', {name: 'Rework request'});
  await answer.getByLabel('Your reply').fill('I will come back on Saturday (E2E test)');
  await answer.getByRole('button', {name: 'I will revisit'}).click();
  await expect(answer).toBeHidden();
  // Closed jobs are under the Closed filter.
  await pro.getByRole('button', {name: 'Closed', exact: true}).click();
  await job.getByRole('button', {name: 'Rate this visit'}).click();
  const rate = pro.getByRole('dialog', {name: 'Rate this visit'});
  await expect(rate).toContainText('only SkillSetu support sees it');
  expect(await axe(pro)).toEqual([]);
  await rate.getByRole('button', {name: 'Save rating'}).click();
  await expect(pro.getByText('Rating saved privately.')).toBeVisible();
  await expect(job.getByRole('button', {name: 'Rate this visit'})).toHaveCount(0);
  // Once rated, the customer's review is published to the professional.
  await expect(job).toContainText('4/5');

  await page.reload();
  await expect(card).toContainText('Rework accepted by the professional');
  await pro.context().close();
});
