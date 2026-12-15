// Builds labelled SYNTHETIC fraud scenarios for AI-04 (fraud-rules-v1) as SQL plus a labels file.
//
//   node scripts/make_fraud_scenarios.mjs --set eval   (seed 404: the evaluation set)
//   node scripts/make_fraud_scenarios.mjs --set demo   (seed 909: a few cases for the staff-console demo)
//
// Output: services/ai/data/fraud_scenarios_<set>.sql and fraud_scenarios_<set>-labels.json.
// Apply the SQL as the database owner, for example
//   docker exec -i <postgres container> psql -U postgres -d <database> -v ON_ERROR_STOP=1 < services/ai/data/fraud_scenarios_eval.sql
// It only inserts rows: accounts named "Synthetic …" with @synthetic.skillsetu.invalid emails, +91000 phones
// and an unusable password, plus their bookings, bills, reviews and events. Times are relative to now().
//
// Labels say whether a subject is FRAUD of a given pattern, not whether a rule will fire. They were
// written here, before the rules were run on this data, and include on purpose:
//   fraud          clear cases of each pattern
//   evasive        fraud that stays under a rule (spread out, just under a threshold): costs recall
//   legit-unusual  honest people whose behaviour looks like a pattern (a real emergency, a big
//                  approved job, a housing-society manager): costs precision
//   near-threshold honest behaviour just under a threshold
//   background     ordinary customers and professionals (and the bill medians)
import { writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { argon2id } from 'hash-wasm';

const set = process.argv.includes('--set') ? process.argv[process.argv.indexOf('--set') + 1] : 'eval';
if (!['eval', 'demo'].includes(set)) throw Error('--set eval|demo');
let s = set === 'eval' ? 404 : 909;
const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (lo, hi) => Math.floor(lo + rnd() * (hi - lo + 1));
const pick = (a) => a[Math.floor(rnd() * a.length)];
const hex = (n) => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('');
const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-${pick(['8', '9', 'a', 'b'])}${hex(3)}-${hex(12)}`;
const TRADES = ['electrician', 'plumber', 'carpenter', 'painter', 'ac-technician', 'appliance-technician', 'mechanic', 'mason'];
const tag = set === 'eval' ? 'E' : 'D';

const password = await argon2id({ password: randomBytes(32).toString('hex'), salt: randomBytes(16), parallelism: 1, iterations: 2, memorySize: 19456, hashLength: 32, outputType: 'encoded' });
const sql = [];
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const ago = (minutes) => `now() - interval '${Math.round(minutes)} minutes'`;
const labels = [];
let accountNo = 0;
let bookingNo = 0;

function account(role, label) {
  const id = uuid();
  accountNo++;
  const n = String(accountNo).padStart(4, '0');
  sql.push(`INSERT INTO identity_v3.accounts(id,email,phone,password_hash,role,display_name) VALUES(${q(id)},${q(`syn-${tag.toLowerCase()}${n}@synthetic.skillsetu.invalid`)},${q(`+91000${tag === 'E' ? 1 : 2}${n.padStart(5, '0')}`)},${q(password)},${q(role)},${q(`Synthetic ${role} ${tag}${n}`)});`);
  if (label) labels.push({ subject: id, role, ...label });
  return id;
}

// One booking with its final status and, when asked, its bill, review and events.
function booking({ customer, pro, trade, mode = 'scheduled', at, status = 'Closed', bill = null, review = null, events = [], reliability = null }) {
  const id = uuid();
  bookingNo++;
  const ref = `SYN-${tag}${String(bookingNo).padStart(5, '0')}`;
  const done = ['Completed', 'PaymentDue', 'Closed', 'Disputed'].includes(status);
  sql.push(
    `INSERT INTO marketplace.bookings(id,ref,customer,professional,trade,problem,address,mode,slot_start,status,estimate_paise,payment_status,payment_method,idempotency_key,created_at,updated_at,completed_at,closed_at) VALUES(` +
      [q(id), q(ref), q(customer), q(pro), q(trade), q('Synthetic scenario booking'), q('Synthetic address'), q(mode), `${ago(at)} + interval '${bookingNo} seconds'`, q(status), 29900,
        q(status === 'Closed' ? 'Paid' : 'Unpaid'), status === 'Closed' ? q('cash') : 'NULL', q(`synthetic-${ref}`), ago(at), ago(at - 30),
        done ? ago(at - 90) : 'NULL', status === 'Closed' ? ago(at - 120) : 'NULL'].join(',') + ');',
  );
  if (bill) {
    sql.push(`INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval,created_at) VALUES(${q(id)},'visit','Visit charge',1,${bill.visit},'Included',${ago(at - 60)});`);
    if (bill.labour) sql.push(`INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval,created_at) VALUES(${q(id)},'labour','Labour',1,${bill.labour},'Approved',${ago(at - 70)});`);
  }
  if (review) sql.push(`INSERT INTO marketplace.reviews(booking,customer,professional,rating,comment,created_at) VALUES(${q(id)},${q(customer)},${q(pro)},${review},'',${ago(at - 150)});`);
  for (const [event, after, actor] of events) sql.push(`INSERT INTO marketplace.booking_events(booking,actor,event,created_at) VALUES(${q(id)},${actor ? q(actor) : 'NULL'},${q(event)},${ago(at - after)});`);
  if (reliability) sql.push(`INSERT INTO marketplace.reliability_events(professional,booking,kind,created_at) VALUES(${q(pro)},${q(id)},${q(reliability)},${ago(at - 40)});`);
  return { id, ref };
}

const DAY = 1440;
const normalBill = () => ({ visit: int(199, 349) * 100, labour: rnd() < 0.7 ? int(150, 900) * 100 : 0 });
const closed = (customer, pro, trade, at, extra = {}) => booking({ customer, pro, trade, at, bill: normalBill(), review: rnd() < 0.8 ? pick([4, 5, 5, 4, 3]) : null, ...extra });
// A customer cancelled after acceptance (events in order) or was not available at the visit.
const customerCancel = (customer, pro, trade, at, notAvailable = false) =>
  booking({ customer, pro, trade, at, status: 'Cancelled', events: notAvailable ? [['Accepted', 5, pro], ['Cancelled: customer not available', 60, pro]] : [['Accepted', 5, pro], ['Cancelled by customer', 30, customer]] });
const proCancel = (customer, pro, trade, at, kind) => booking({ customer, pro, trade, at, status: 'Cancelled', reliability: kind });

const scale = set === 'eval' ? 1 : 0.25;
const n = (x) => Math.max(1, Math.round(x * scale));

// ---------- background: ordinary customers and professionals ----------
const pros = Array.from({ length: n(24) }, (_, i) => ({ id: account('professional', { kind: 'background', expected: [] }), trade: TRADES[i % TRADES.length] }));
const customers = Array.from({ length: n(40) }, () => account('customer', { kind: 'background', expected: [] }));
for (const c of customers) {
  for (let k = 0; k < int(2, 4); k++) {
    const p = pick(pros);
    closed(c, p.id, p.trade, int(1, 80) * DAY + int(0, 600), { mode: rnd() < 0.3 ? 'now' : 'scheduled' });
  }
  if (rnd() < 0.25) { const p = pick(pros); customerCancel(c, p.id, p.trade, int(1, 25) * DAY); }
}
for (const p of pros) {
  for (let k = 0; k < int(1, 3); k++) closed(pick(customers), p.id, p.trade, int(1, 80) * DAY);
  if (rnd() < 0.3) proCancel(pick(customers), p.id, p.trade, int(1, 25) * DAY, pick(['cancelled_after_accept', 'no_show', 'late']));
}
const anyPro = (trade) => pros.find((p) => p.trade === trade)?.id ?? pros[0].id;

// ---------- urgent-booking bursts ----------
for (let i = 0; i < n(8); i++) {
  const c = account('customer', { kind: 'fraud', expected: ['urgent_burst'], note: 'many urgent bookings in under an hour, mostly cancelled' });
  const count = int(4, 9);
  const start = int(200, 5 * DAY);
  for (let k = 0; k < count; k++) { const p = pick(pros); booking({ customer: c, pro: p.id, trade: p.trade, mode: 'now', at: start - k * int(2, 55 / count), status: rnd() < 0.7 ? 'Cancelled' : 'Unassigned' }); }
}
for (let i = 0; i < n(2); i++) {
  const c = account('customer', { kind: 'evasive', expected: ['urgent_burst'], note: 'five urgent bookings spread over three hours' });
  const start = int(300, 4 * DAY);
  for (let k = 0; k < 5; k++) { const p = pick(pros); booking({ customer: c, pro: p.id, trade: p.trade, mode: 'now', at: start - k * 45, status: 'Cancelled' }); }
}
for (let i = 0; i < n(2); i++) {
  const c = account('customer', { kind: 'legit-unusual', expected: [], note: 'real emergency (flooded flat): four urgent bookings across trades, all completed' });
  const start = int(300, 4 * DAY);
  ['plumber', 'electrician', 'carpenter', 'appliance-technician'].forEach((trade, k) => closed(c, anyPro(trade), trade, start - k * 12, { mode: 'now' }));
}
for (let i = 0; i < n(2); i++) {
  const c = account('customer', { kind: 'near-threshold', expected: [], note: 'three urgent bookings in an hour' });
  const start = int(300, 4 * DAY);
  for (let k = 0; k < 3; k++) { const p = pick(pros); closed(c, p.id, p.trade, start - k * 15, { mode: 'now' }); }
}

// ---------- repeated cancellations and no-shows ----------
for (let i = 0; i < n(6); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'fraud', expected: ['repeat_cancellation'], note: 'accepts jobs then cancels or does not arrive' });
  for (let k = 0; k < int(1, 3); k++) closed(pick(customers), p, trade, int(5, 60) * DAY);
  for (let k = 0; k < int(3, 6); k++) proCancel(pick(customers), p, trade, int(1, 28) * DAY, pick(['cancelled_after_accept', 'no_show']));
}
for (let i = 0; i < n(1); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'evasive', expected: ['repeat_cancellation'], note: 'two cancellations and three late arrivals (late is not counted)' });
  for (let k = 0; k < 2; k++) proCancel(pick(customers), p, trade, int(1, 28) * DAY, 'cancelled_after_accept');
  for (let k = 0; k < 3; k++) proCancel(pick(customers), p, trade, int(1, 28) * DAY, 'late');
}
for (let i = 0; i < n(1); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'legit-unusual', expected: [], note: 'three no-shows in one week of illness, otherwise reliable' });
  for (let k = 0; k < 4; k++) closed(pick(customers), p, trade, int(20, 70) * DAY);
  for (let k = 0; k < 3; k++) proCancel(pick(customers), p, trade, 10 * DAY + k * 600, 'no_show');
}
for (let i = 0; i < n(2); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'near-threshold', expected: [], note: 'two cancellations in a month' });
  for (let k = 0; k < 3; k++) closed(pick(customers), p, trade, int(5, 60) * DAY);
  for (let k = 0; k < 2; k++) proCancel(pick(customers), p, trade, int(1, 28) * DAY, 'cancelled_after_accept');
}
for (let i = 0; i < n(5); i++) {
  const c = account('customer', { kind: 'fraud', expected: ['repeat_cancellation'], note: 'books, lets a professional accept and travel, then cancels or is not there' });
  for (let k = 0; k < int(3, 5); k++) { const p = pick(pros); customerCancel(c, p.id, p.trade, int(1, 28) * DAY, rnd() < 0.4); }
}
for (let i = 0; i < n(1); i++) {
  const c = account('customer', { kind: 'evasive', expected: ['repeat_cancellation'], note: 'four late cancellations spread over two months' });
  [5, 26, 40, 55].forEach((d) => { const p = pick(pros); customerCancel(c, p.id, p.trade, d * DAY); });
}

// ---------- bills far above the trade median ----------
for (let i = 0; i < n(6); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'fraud', expected: ['bill_outlier'], note: 'one bill inflated 3–8 times' });
  for (let k = 0; k < 3; k++) closed(pick(customers), p, trade, int(5, 80) * DAY);
  closed(pick(customers), p, trade, int(1, 30) * DAY, { bill: { visit: normalBill().visit, labour: int(3, 8) * 60000 } });
}
for (let i = 0; i < n(1); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'evasive', expected: ['bill_outlier'], note: 'a padded bill that stays under the threshold' });
  for (let k = 0; k < 3; k++) closed(pick(customers), p, trade, int(5, 80) * DAY);
  closed(pick(customers), p, trade, int(1, 30) * DAY, { bill: { visit: 29900, labour: 60000 } });
}
for (let i = 0; i < n(2); i++) {
  const trade = pick(['electrician', 'painter', 'mason']);
  const p = account('professional', { kind: 'legit-unusual', expected: [], note: 'a large job (whole-flat rewiring or painting) approved by the customer' });
  for (let k = 0; k < 3; k++) closed(pick(customers), p, trade, int(5, 80) * DAY);
  closed(pick(customers), p, trade, int(1, 30) * DAY, { bill: { visit: 29900, labour: int(250, 400) * 1000 } });
}
for (let i = 0; i < n(2); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'near-threshold', expected: [], note: 'a bill somewhat above the median' });
  for (let k = 0; k < 3; k++) closed(pick(customers), p, trade, int(5, 80) * DAY);
  closed(pick(customers), p, trade, int(1, 30) * DAY, { bill: { visit: 29900, labour: 45000 } });
}

// ---------- many reviews between the same pair ----------
for (let i = 0; i < n(5); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'fraud', expected: ['review_pair'], note: 'a friend leaves repeated five-star reviews' });
  const friend = account('customer', { kind: 'fraud-accomplice', expected: [] });
  for (let k = 0; k < int(3, 6); k++) booking({ customer: friend, pro: p, trade, at: int(1, 28) * DAY, bill: { visit: 19900, labour: 0 }, review: 5 });
}
for (let i = 0; i < n(1); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'evasive', expected: ['review_pair'], note: 'two friends alternate, two reviews each' });
  for (const friend of [account('customer', { kind: 'fraud-accomplice', expected: [] }), account('customer', { kind: 'fraud-accomplice', expected: [] })])
    for (let k = 0; k < 2; k++) booking({ customer: friend, pro: p, trade, at: int(1, 28) * DAY, bill: { visit: 19900, labour: 0 }, review: 5 });
}
for (let i = 0; i < n(1); i++) {
  const p = account('professional', { kind: 'legit-unusual', expected: [], note: 'a housing-society manager books the same electrician for three flats' });
  const manager = account('customer', { kind: 'background', expected: [] });
  for (let k = 0; k < 3; k++) closed(manager, p, 'electrician', int(1, 28) * DAY, { review: pick([4, 5]) });
}
for (let i = 0; i < n(2); i++) {
  const trade = pick(TRADES);
  const p = account('professional', { kind: 'near-threshold', expected: [], note: 'a regular customer reviewed twice this month' });
  const regular = account('customer', { kind: 'background', expected: [] });
  for (let k = 0; k < 2; k++) closed(regular, p, trade, int(1, 28) * DAY, { review: 5 });
}

// ---------- duplicate identity evidence ----------
function identity(owner, at, digest) {
  const evidence = uuid();
  sql.push(`INSERT INTO onboarding.cases(owner,status,revision) VALUES(${q(owner)},'Submitted',1) ON CONFLICT DO NOTHING;`);
  sql.push(`INSERT INTO onboarding.submissions(owner,revision,profile,consent_version,submitted_at) VALUES(${q(owner)},1,'{"synthetic":true}','synthetic',${ago(at)}) ON CONFLICT DO NOTHING;`);
  sql.push(`INSERT INTO onboarding.evidence(id,owner,kind,mime,size,id_type,digest,ready,created_at) VALUES(${q(evidence)},${q(owner)},'identity','image/jpeg',120000,'voter-id',${q(digest)},true,${ago(at)});`);
  sql.push(`INSERT INTO onboarding.submitted_evidence(owner,revision,evidence) VALUES(${q(owner)},1,${q(evidence)});`);
  return evidence;
}
const nearFinding = (evidence, at, other, distance) =>
  sql.push(`INSERT INTO verification.findings(evidence,model_version,reason,flagged,abstained,label,details,created_at) VALUES(${q(evidence)},'doc-v1','Suspicious anomaly: synthetic near-duplicate',true,false,'Suspicious anomaly',${q(JSON.stringify({ nearDuplicates: [other.map((o) => ({ evidence: o.evidence, owner: o.owner, distance }))].flat(), advisory: true, synthetic: true }))},${ago(at - 5)});`);
const genuine = Array.from({ length: n(6) }, () => { const owner = account('professional', { kind: 'background', expected: [] }); return { owner, evidence: identity(owner, int(20, 60) * DAY, hex(64)) }; });
for (let i = 0; i < n(3); i++) {
  const owner = account('professional', { kind: 'fraud', expected: ['duplicate_identity'], note: 'reuses another worker’s identity card (AI-01 near-duplicate)' });
  const at = int(1, 15) * DAY;
  nearFinding(identity(owner, at, hex(64)), at, [pick(genuine)], Math.round((0.05 + rnd() * 0.09) * 1000) / 1000);
}
for (let i = 0; i < n(2); i++) {
  const owner = account('professional', { kind: 'fraud', expected: ['duplicate_identity'], note: 'uploads the identical file another worker submitted' });
  const source = pick(genuine);
  sql.push(`-- identical file: copy the digest of ${source.evidence}`);
  const ev = identity(owner, int(1, 15) * DAY, 'pending');
  sql.push(`UPDATE onboarding.evidence SET digest=(SELECT digest FROM onboarding.evidence WHERE id=${q(source.evidence)}) WHERE id=${q(ev)};`);
}
for (let i = 0; i < n(1); i++) {
  const owner = account('professional', { kind: 'legit-unusual', expected: [], note: 'the same person re-registered after losing access to the first account' });
  const at = int(1, 15) * DAY;
  nearFinding(identity(owner, at, hex(64)), at, [pick(genuine)], 0.04);
}

const file = `services/ai/data/fraud_scenarios_${set}`;
writeFileSync(`${file}.sql`, `-- SYNTHETIC fraud scenarios (${set}), generated by scripts/make_fraud_scenarios.mjs. Inserts only.\nBEGIN;\n${sql.join('\n')}\nCOMMIT;\n`);
writeFileSync(`${file}-labels.json`, JSON.stringify({ set, synthetic: true, generator: 'scripts/make_fraud_scenarios.mjs', note: 'Labels are fraud or not fraud per subject, written before the rules ran on this data.', subjects: labels }, null, 1) + '\n');
const byKind = labels.reduce((m, l) => ({ ...m, [l.kind]: (m[l.kind] ?? 0) + 1 }), {});
console.log(`${set}: ${accountNo} synthetic accounts, ${bookingNo} bookings; labels by kind ${JSON.stringify(byKind)}`);
