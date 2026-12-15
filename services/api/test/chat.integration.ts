import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';

// Phase F (migration 020): booking chat is private to the booking's customer and current
// professional, stores only masked text, is rate limited, and support can read it only while
// the booking is Disputed (logged, and shown on the timeline). The help assistant answers from
// fixed rules, refuses medical and legal questions, and uses a rewording only when it is faithful.
test('booking chat, dispute-only staff access and the help assistant', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (d: string) => execFileSync(process.execPath, ['services/api/dist/migrate.mjs', d], { stdio: 'pipe' });
  migrate('up');
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  const rephraseCalls: string[] = [];
  let rephraseReply: (text: string) => string | null = () => null;
  const config = {
    pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false,
    delivery: { async send() {} },
    brain: { async classify() { return null; } },
    helpRephrase: async (text: string) => {
      rephraseCalls.push(text);
      return rephraseReply(text);
    },
  };
  const server = createApp(pool, await identity(config)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port + '/api/v1/auth/market';
  async function account(role: string, name = 'Synthetic account') {
    const staff = !['customer', 'professional'].includes(role);
    const token = randomBytes(32).toString('hex');
    const { rows: [a] } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [randomUUID() + '@example.invalid', staff ? null : randomUUID(), randomUUID(), role, name, staff ? randomUUID() : null],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const headers = {
      Origin: staff ? staffOrigin : webOrigin,
      Cookie: (staff ? 'skillsetu_staff=' : 'skillsetu_session=') + token,
      'Content-Type': 'application/json',
      'X-SkillSetu-Request': '1',
    };
    const call = async (path: string, body?: object) => {
      const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    };
    return { id: a.id as string, call };
  }
  const anonymous = async (path: string, body?: object) => {
    const r = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { Origin: webOrigin, 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, body: await r.json() };
  };
  async function booking(customer: string, pro: string, status = 'Accepted') {
    const { rows: [b] } = await admin.query(
      `INSERT INTO marketplace.bookings(ref,customer,professional,trade,problem,address,locality,mode,slot_start,status,estimate_paise,idempotency_key,start_code)
       VALUES($1,$2,$3,'plumber','Synthetic leak','Synthetic address','kothrud','scheduled',now(),$4,24900,$5,'4321') RETURNING id,ref`,
      ['C' + randomBytes(4).toString('hex'), customer, pro, status, randomUUID()],
    );
    return b as { id: string; ref: string };
  }
  try {
    const customer = await account('customer', 'Asha Synthetic Customer');
    const pro = await account('professional', 'Synthetic Chat Professional');
    const otherCustomer = await account('customer');
    const otherPro = await account('professional', 'Synthetic Second Professional');
    const support = await account('support', 'Synthetic support');
    const verifier = await account('verifier');

    // 1. A requested booking has no chat yet; outsiders and staff cannot use the party routes.
    const waiting = await booking(customer.id, pro.id, 'Requested');
    const early = await customer.call(`/bookings/${waiting.id}/chat`);
    assert.deepEqual([early.status, early.body.canSend, early.body.messages], [200, false, []]);
    assert.equal((await customer.call(`/bookings/${waiting.id}/chat`, { body: 'Hello' })).body.error, 'chat_closed');

    const b = await booking(customer.id, pro.id);
    assert.equal((await otherCustomer.call(`/bookings/${b.id}/chat`)).status, 404);
    assert.equal((await otherPro.call(`/bookings/${b.id}/chat`, { body: 'Hi' })).status, 404);
    assert.equal((await support.call(`/bookings/${b.id}/chat`)).status, 403);
    assert.equal((await customer.call(`/bookings/${b.id}/chat`, { body: '   ' })).status, 400);
    assert.equal((await customer.call(`/bookings/${b.id}/chat`, { body: 'x'.repeat(1001) })).status, 400);

    // 2. Contact details are masked before storage; ordinary numbers stay.
    const sent = await customer.call(`/bookings/${b.id}/chat`, { body: 'Call 98765 43210 or mail asha@example.com, UPI asha@okaxis. Gate 4, come at 10:30.' });
    assert.equal(sent.status, 201);
    assert.equal(sent.body.body, 'Call [phone hidden] or mail [email hidden], UPI [UPI ID hidden]. Gate 4, come at 10:30.');
    assert.equal(sent.body.masked, true);
    const stored = await admin.query('SELECT body FROM marketplace.booking_messages WHERE booking=$1', [b.id]);
    assert.equal(stored.rows.some((r) => /98765|example\.com|okaxis/.test(r.body)), false, 'the original contact detail is never stored');

    // 3. The other side sees it as unread, reads it, replies; "after" returns only newer messages.
    assert.deepEqual((await pro.call('/chats/unread')).body.unread, [{ booking: b.id, count: 1 }]);
    const proView = await pro.call(`/bookings/${b.id}/chat`);
    assert.deepEqual([proView.body.partner, proView.body.canSend, proView.body.messages.length, proView.body.messages[0].mine, proView.body.messages[0].role], ['Asha', true, 1, false, 'customer']);
    assert.deepEqual((await pro.call('/chats/unread')).body.unread, []);
    const reply = await pro.call(`/bookings/${b.id}/chat`, { body: 'On my way at 10:30.' });
    assert.equal(reply.body.masked, false);
    assert.deepEqual((await customer.call('/chats/unread')).body.unread, [{ booking: b.id, count: 1 }]);
    const newer = await customer.call(`/bookings/${b.id}/chat?after=${sent.body.id}`);
    assert.deepEqual(newer.body.messages.map((m: { body: string }) => m.body), ['On my way at 10:30.']);
    assert.equal(newer.body.partner, 'Synthetic Chat Professional');
    assert.equal((await customer.call(`/bookings/${b.id}/chat?after=-1`)).status, 400);

    // 4. Rate limit per person per minute (a setting staff can change).
    await admin.query("UPDATE marketplace.settings SET value=3 WHERE key='chat_messages_per_minute'");
    assert.equal((await pro.call(`/bookings/${b.id}/chat`, { body: 'Two' })).status, 201);
    assert.equal((await pro.call(`/bookings/${b.id}/chat`, { body: 'Three' })).status, 201);
    assert.equal((await pro.call(`/bookings/${b.id}/chat`, { body: 'Four' })).body.error, 'too_fast');
    await admin.query("UPDATE marketplace.settings SET value=10 WHERE key='chat_messages_per_minute'");

    // 5. Support can read only inside a dispute; every read is logged, the timeline says so once.
    assert.equal((await support.call(`/staff/bookings/${b.id}/chat`)).body.error, 'chat_private');
    for (const next of ['InProgress', 'Completed', 'Disputed']) await admin.query('UPDATE marketplace.bookings SET status=$2 WHERE id=$1', [b.id, next]);
    assert.equal((await verifier.call(`/staff/bookings/${b.id}/chat`)).status, 403);
    assert.equal((await customer.call(`/staff/bookings/${b.id}/chat`)).status, 403);
    const read = await support.call(`/staff/bookings/${b.id}/chat`);
    assert.equal(read.status, 200);
    assert.deepEqual(read.body.messages.map((m: { author: string; role: string }) => [m.role, m.author]).slice(0, 2), [['customer', 'Asha Synthetic Customer'], ['professional', 'Synthetic Chat Professional']]);
    await support.call(`/staff/bookings/${b.id}/chat`);
    const log = await admin.query('SELECT count(*)::int AS n FROM marketplace.chat_access_log WHERE booking=$1', [b.id]);
    assert.equal(log.rows[0].n, 2);
    const events = await admin.query("SELECT count(*)::int AS n FROM marketplace.booking_events WHERE booking=$1 AND event='Support read the chat for the dispute'", [b.id]);
    assert.equal(events.rows[0].n, 1);
    // Both sides can still write during the dispute.
    assert.equal((await customer.call(`/bookings/${b.id}/chat`, { body: 'The tap still drips.' })).status, 201);

    // 6. A closed booking is read-only. If the job passes to another professional, the earlier
    //    professional loses access and the new one starts a fresh conversation.
    await admin.query("UPDATE marketplace.bookings SET status='Closed' WHERE id=$1", [b.id]);
    const closed = await customer.call(`/bookings/${b.id}/chat`);
    assert.deepEqual([closed.body.canSend, closed.body.messages.length], [false, 5]);
    assert.equal((await customer.call(`/bookings/${b.id}/chat`, { body: 'Thanks' })).body.error, 'chat_closed');
    const moved = await booking(customer.id, pro.id);
    await customer.call(`/bookings/${moved.id}/chat`, { body: 'Please bring a ladder.' });
    await admin.query('UPDATE marketplace.bookings SET professional=$2 WHERE id=$1', [moved.id, otherPro.id]);
    assert.equal((await pro.call(`/bookings/${moved.id}/chat`)).status, 404);
    assert.deepEqual((await otherPro.call(`/bookings/${moved.id}/chat`)).body.messages, []);
    assert.deepEqual((await customer.call(`/bookings/${moved.id}/chat`)).body.messages, []);
    assert.deepEqual((await otherPro.call('/chats/unread')).body.unread, []);

    // 7. Help assistant: works signed out, in three languages, with live rule numbers and links.
    const topics = await anonymous('/help/assistant?locale=mr');
    assert.deepEqual([topics.status, topics.body.topics.length, topics.body.rephraseAvailable], [200, 10, true]);
    const book = await anonymous('/help/assistant', { locale: 'en', question: 'How do I book a plumber?' });
    assert.deepEqual([book.body.kind, book.body.topic, book.body.links[0].href, book.body.rephrased], ['faq', 'book', '/en/find', false]);
    const code = await anonymous('/help/assistant', { locale: 'hi', question: 'मेरा स्टार्ट कोड कहाँ है' });
    assert.equal(code.body.topic, 'start_code');
    assert.match(code.body.answer, /4 अंकों/);
    assert.equal(code.body.links[1].href, '/hi/help/start-code');
    await admin.query("UPDATE marketplace.settings SET value=36 WHERE key='dispute_first_response_hours'");
    const dispute = await anonymous('/help/assistant', { locale: 'mr', topic: 'dispute' });
    assert.match(dispute.body.answer, /36 तासांत/);
    assert.doesNotMatch(dispute.body.answer, /[{}]/);
    await admin.query("UPDATE marketplace.settings SET value=24 WHERE key='dispute_first_response_hours'");
    const medical = await anonymous('/help/assistant', { locale: 'en', question: 'I got a shock, which medicine should I take?' });
    assert.deepEqual([medical.body.kind, medical.body.topic], ['refusal', 'medical']);
    assert.match(medical.body.answer, /can’t give medical advice.*112.*108/s);
    const legal = await anonymous('/help/assistant', { locale: 'hi', question: 'क्या मैं कोर्ट में केस कर सकता हूँ' });
    assert.deepEqual([legal.body.kind, legal.body.topic], ['refusal', 'legal']);
    const gas = await anonymous('/help/assistant', { locale: 'en', question: 'I can smell gas in the kitchen' });
    assert.deepEqual([gas.body.kind, gas.body.topic], ['safety', 'sos']);
    const unknown = await anonymous('/help/assistant', { locale: 'en', question: 'zzzz' });
    assert.deepEqual([unknown.body.kind, unknown.body.links[0].href], ['fallback', '/en/help/requests']);
    assert.equal((await anonymous('/help/assistant', { locale: 'en', question: 'book', topic: 'book' })).status, 400);
    assert.equal((await anonymous('/help/assistant', { locale: 'fr', question: 'book' })).status, 400);

    // 8. Rewording is used only when faithful, and never for safety, refusals or fallbacks.
    assert.equal(rephraseCalls.length, 3, 'only the three FAQ answers were offered for rewording');
    rephraseReply = (t) => t.replace('24', '48');
    const changed = await anonymous('/help/assistant', { locale: 'en', topic: 'payment' });
    assert.deepEqual([changed.body.rephrased, /24 hours/.test(changed.body.answer)], [false, true]);
    rephraseReply = () => 'You pay once the job is done, and only for the bill lines you said yes to. Use cash or the demo UPI button, which is simulated in the pilot so no money moves. Pay or raise a dispute within 24 hours.';
    const reworded = await anonymous('/help/assistant', { locale: 'en', topic: 'payment' });
    assert.deepEqual([reworded.body.rephrased, reworded.body.answer.startsWith('You pay once')], [true, true]);
    const calls = rephraseCalls.length;
    await anonymous('/help/assistant', { locale: 'en', question: 'there is a fire' });
    await anonymous('/help/assistant', { locale: 'en', question: 'need a lawyer' });
    assert.equal(rephraseCalls.length, calls);

    // 9. Rollback withdraws access and keeps every message and access record.
    migrate('down-extensions');
    await assert.rejects(pool.query('SELECT 1 FROM marketplace.booking_messages LIMIT 1'));
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM marketplace.booking_messages WHERE booking=$1', [b.id])).rows[0].n, 5);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM marketplace.chat_access_log')).rows[0].n, 2);
    migrate('up');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM marketplace.booking_messages WHERE booking=$1', [b.id])).rows[0].n, 5);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
