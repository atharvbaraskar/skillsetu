// End-to-end marketplace check against a running local API with demo data.
// Usage: node tests/marketplace/flow.mjs   (API on 127.0.0.1:4100, AI on 8100, demo seed applied)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const API = process.env.SKILLSETU_API ?? 'http://127.0.0.1:4100/api/v1/auth';
const WEB = 'http://127.0.0.1:3000';
function client() {
  let cookie = '';
  return async function call(path, body, method = body ? 'POST' : 'GET') {
    const r = await fetch(API + path, {
      method,
      headers: { Origin: WEB, Cookie: cookie, ...(body ? { 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
}
const results = [];
const step = (name, fn) => fn().then(() => results.push('PASS ' + name), (e) => { results.push('FAIL ' + name + ': ' + e.message); throw e; });

const visitor = client();
const customer = client();
const pro = client();
let interp, match, booking;
await step('AI interprets a Marathi problem', async () => {
  const r = await visitor('/market/interpret', { text: 'माझ्या घरातील नळातून पाणी गळत आहे, कोथरूड' });
  assert.equal(r.status, 200);
  assert.equal(r.body.trade, 'plumber');
});
await step('AI interprets English AC problem with locality hint', async () => {
  interp = await visitor('/market/interpret', { text: 'My split AC is running but not cooling. I live in Kothrud, Pune.' });
  assert.equal(interp.body.trade, 'ac-technician');
  assert.equal(interp.body.localityHint.slug, 'kothrud');
});
await step('Matching ranks only eligible AC professionals, with explanations', async () => {
  match = await visitor('/market/match', { trade: 'ac-technician', skills: ['filter-care'], locality: 'kothrud', requestId: interp.body.requestId });
  assert.equal(match.status, 200);
  assert(match.body.results.length >= 1);
  for (const r of match.body.results) assert(r.skills.every((s) => ['filter-care', 'ac-parts'].includes(s.slug)));
  assert(match.body.results[0].reasons.length >= 3);
});
await step('Pending (unapproved) professional never appears', async () => {
  const r = await visitor('/market/match', { trade: 'electrician', skills: [], locality: 'deccan' });
  assert(!r.body.results.some((x) => x.name === 'Pooja Wagh'));
});
await step('Visitor cannot book without signing in', async () => {
  const r = await visitor('/market/bookings', { professional: match.body.results[0].id, trade: 'ac-technician', problem: 'AC not cooling', address: 'Flat 4, Kothrud', mode: 'now', idempotencyKey: randomUUID() });
  assert.equal(r.status, 401);
});
const proEmail = match.body.results[0].name.toLowerCase().replace(/[^a-z]+/g, '.') + '.demo@skillsetu.local';
await step('"As soon as possible" needs the professional online', async () => {
  assert.equal((await pro('/login', { email: proEmail, password: 'DemoWorker123!' })).status, 204);
  assert.equal((await pro('/market/pro/online', { online: true })).status, 200);
  const slots = await visitor('/market/slots?trade=ac-technician&locality=kothrud');
  assert.equal(slots.body.asap, true);
  assert(slots.body.windows.length > 0 && slots.body.windows.every((w) => new Date(w.start).getUTCMinutes() === 30), 'windows start on the IST hour');
});
await step('Customer signs in and books (idempotent)', async () => {
  assert.equal((await customer('/login', { email: 'customer.demo@skillsetu.local', password: 'DemoCustomer123!' })).status, 204);
  const top = match.body.results[0];
  const key = randomUUID();
  const body = { professional: top.id, trade: 'ac-technician', skills: ['filter-care'], problem: 'Split AC is running but not cooling', address: 'Flat 4, Shanti Apartments, Kothrud', locality: 'kothrud', mode: 'now', idempotencyKey: key, requestId: interp.body.requestId, matchScore: top.score };
  const first = await customer('/market/bookings', body);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const again = await customer('/market/bookings', body);
  assert.equal(again.body.id, first.body.id);
  booking = first.body;
  assert.equal(booking.status, 'Requested');
  assert.equal(booking.estimatePaise, top.visitFeePaise);
});
await step('Same slot cannot be double-booked', async () => {
  const r = await customer('/market/bookings', { professional: booking.professional.id, trade: 'ac-technician', problem: 'Second AC', address: 'Flat 9, Kothrud', mode: 'now', idempotencyKey: randomUUID() });
  assert.equal(r.status, 409);
});
await step('Professional sees request without full address, accepts', async () => {
  const list = await pro('/market/pro/bookings');
  const mine = list.body.bookings.find((b) => b.id === booking.id);
  assert.equal(mine.address, null);
  const accepted = await pro('/market/pro/bookings/' + booking.id + '/accept', {});
  assert.equal(accepted.body.status, 'Accepted');
  assert.equal(accepted.body.startCode, undefined);
});
await step('Customer cannot act as professional', async () => {
  const r = await customer('/market/pro/bookings/' + booking.id + '/complete', {});
  assert.equal(r.status, 403);
});
await step('Wrong start code is rejected, right code starts the job', async () => {
  const mine = (await customer('/market/bookings')).body.bookings.find((b) => b.id === booking.id);
  assert.match(mine.startCode, /^\d{4}$/);
  const wrong = String((Number(mine.startCode) + 1) % 10000).padStart(4, '0');
  assert.equal((await pro('/market/pro/bookings/' + booking.id + '/start', { code: wrong })).status, 400);
  const started = await pro('/market/pro/bookings/' + booking.id + '/start', { code: mine.startCode });
  assert.equal(started.body.status, 'InProgress');
});
let item;
await step('Extra work needs customer approval before payment', async () => {
  const r = await pro('/market/pro/bookings/' + booking.id + '/items', { kind: 'material', label: 'Gas top-up (R32)', quantity: 1, unitPaise: 150000 });
  item = r.body.items.find((i) => i.approval === 'Pending');
  assert(item);
  assert.equal((await pro('/market/pro/bookings/' + booking.id + '/complete', {})).body.status, 'Completed');
  assert.equal((await customer('/market/bookings/' + booking.id + '/pay', { method: 'cash' })).status, 409);
  const approved = await customer('/market/bookings/' + booking.id + '/items/' + item.id, { decision: 'Approved' });
  assert.equal(approved.body.totalPaise, booking.estimatePaise + 150000);
});
await step('Payment closes the booking; review allowed once', async () => {
  const paid = await customer('/market/bookings/' + booking.id + '/pay', { method: 'upi-simulated' });
  assert.equal(paid.body.status, 'Closed');
  assert.equal((await customer('/market/bookings/' + booking.id + '/review', { rating: 5, comment: 'Cooling fixed quickly.' })).status, 200);
  assert.equal((await customer('/market/bookings/' + booking.id + '/review', { rating: 1 })).body.error, 'reason_required', 'a low rating needs a reason');
  assert.equal((await customer('/market/bookings/' + booking.id + '/review', { rating: 1, tags: ['quality'] })).status, 409, 'one review per booking');
});
await step('Professional rates the customer privately; customer can claim rework once', async () => {
  assert.equal((await pro('/market/pro/bookings/' + booking.id + '/rate-customer', { rating: 5, note: 'Synthetic flow rating' })).status, 200);
  const claim = await customer('/market/bookings/' + booking.id + '/rework', { note: 'Cooling dropped again next day' });
  assert.equal(claim.body.rework.status, 'Open');
  assert.equal((await customer('/market/bookings/' + booking.id + '/rework', { note: 'Again' })).status, 409);
  assert.equal((await pro('/market/pro/bookings/' + booking.id + '/rework', { decision: 'Accepted', response: 'Will check the gas pressure' })).body.rework.status, 'Accepted');
});
await step('Invalid transition is refused', async () => {
  assert.equal((await pro('/market/pro/bookings/' + booking.id + '/accept', {})).status, 409);
});
await step('Professional summary shows earnings and trust', async () => {
  const s = await pro('/market/pro/summary');
  assert.equal(s.body.application.status, 'Approved');
  assert(s.body.stats.earned >= booking.estimatePaise);
});
await step('Book best match: offered to one professional, nobody named yet; cancel withdraws it', async () => {
  const slots = await customer('/market/slots?trade=ac-technician&locality=kothrud');
  const window = slots.body.windows.find((w) => w.free > 0);
  assert(window, 'a free window');
  const r = await customer('/market/bookings', { dispatch: 'best_match', trade: 'ac-technician', problem: 'AC service before summer', address: 'Flat 4, Shanti Apartments, Kothrud', locality: 'kothrud', mode: 'scheduled', slot: window.start, idempotencyKey: randomUUID() });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.professional, null);
  assert.equal(r.body.offer.made, 1);
  assert.equal((await customer('/market/bookings/' + r.body.id + '/cancel', {})).body.status, 'Cancelled');
});
await step('Professional goes offline again', async () => {
  assert.equal((await pro('/market/pro/online', { online: false })).body.online, false);
});
console.log(results.join('\n'));
