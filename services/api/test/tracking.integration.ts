import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';
import { fraudTick } from '../src/fraud.ts';
import { purgeLocations } from '../src/tracking.ts';

// Phase E (migration 019): live tracking is readable only by the booking's customer and
// professional, accepts points only on the way, streams over Server-Sent Events and stops at
// arrival and job start; points are purged after 24 hours; the AI-04 location-jump rule uses
// accurate device points only and keeps no coordinates; earnings and job history.
test('live tracking, location purge, location-jump rule, earnings and job history', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (d: string) => execFileSync(process.execPath, ['services/api/dist/migrate.mjs', d], { stdio: 'pipe' });
  migrate('up');
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  const config = {
    pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false,
    delivery: { async send() {} },
    brain: { async classify() { return null; } },
  };
  const serve = async (router: Awaited<ReturnType<typeof identity>>) => {
    const server = createApp(pool, router).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    return { server, base: 'http://127.0.0.1:' + addr.port + '/api/v1/auth/market' };
  };
  const demo = await serve(await identity({ ...config, demoTools: true, simulateStepMs: 150 }));
  const plain = await serve(await identity(config));
  // A stand-in OSRM router: records what it was asked and answers with a fixed three-bend route.
  const asked: string[] = [];
  const router = createServer((req, res) => {
    asked.push(req.url ?? '');
    const m = /driving\/([\d.]+),([\d.]+);([\d.]+),([\d.]+)/.exec(req.url ?? '');
    const [fLng, fLat, tLng, tLat] = (m ?? []).slice(1).map(Number) as [number, number, number, number];
    const coordinates = [[fLng, fLat], [fLng, (fLat + tLat) / 2], [(fLng + tLng) / 2, (fLat + tLat) / 2], [tLng, tLat]];
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates } }] }));
  }).listen(0, '127.0.0.1');
  await once(router, 'listening');
  const routerAddr = router.address();
  assert(routerAddr && typeof routerAddr !== 'string');
  const routed = await serve(await identity({ ...config, demoTools: true, simulateStepMs: 150, routeUrl: 'http://127.0.0.1:' + routerAddr.port }));
  const base = demo.base;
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
    const call = async (path: string, body?: object, at = base) => {
      const r = await fetch(at + path, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    };
    // Reads a Server-Sent Events stream until `done` says stop (or the timeout).
    const listen = async (path: string) => {
      const ctrl = new AbortController();
      const r = await fetch(base + path, { headers: { Origin: headers.Origin, Cookie: headers.Cookie }, signal: ctrl.signal });
      const events: { event: string; data: Record<string, unknown> }[] = [];
      let buffer = '';
      let ended = false;
      const reader = r.body!.getReader();
      const pump = (async () => {
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += new TextDecoder().decode(value);
            let cut;
            while ((cut = buffer.indexOf('\n\n')) >= 0) {
              const block = buffer.slice(0, cut);
              buffer = buffer.slice(cut + 2);
              const event = /^event: (.+)$/m.exec(block)?.[1];
              const data = /^data: (.+)$/m.exec(block)?.[1];
              if (event && data) events.push({ event, data: JSON.parse(data) });
            }
          }
        } catch {
          // aborted
        }
        ended = true;
      })();
      const until = async (ok: () => boolean, ms = 8000) => {
        const stop = Date.now() + ms;
        while (!ok() && Date.now() < stop) await new Promise((w) => setTimeout(w, 50));
        assert(ok(), 'stream condition not reached: ' + JSON.stringify(events.map((e) => e.event)));
      };
      return { status: r.status, type: r.headers.get('content-type'), events, until, ended: () => ended, close: async () => { ctrl.abort(); await pump; } };
    };
    return { id: a.id as string, call, listen };
  }
  async function booking(customer: string, pro: string, extra: { status?: string; locality?: string } = {}) {
    const { rows: [b] } = await admin.query(
      `INSERT INTO marketplace.bookings(ref,customer,professional,trade,problem,address,locality,mode,slot_start,status,estimate_paise,idempotency_key,start_code)
       VALUES($1,$2,$3,'plumber','Synthetic leak','Synthetic address',$4,'scheduled',now(),$5,24900,$6,'4321') RETURNING id,ref`,
      ['T' + randomBytes(4).toString('hex'), customer, pro, extra.locality ?? 'kothrud', extra.status ?? 'Accepted', randomUUID()],
    );
    await admin.query("INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval) VALUES($1,'visit','Visit charge',1,24900,'Included')", [b.id]);
    return b as { id: string; ref: string };
  }
  const servers = [demo.server, plain.server, routed.server, router];
  try {
    const customer = await account('customer', 'Synthetic tracking customer');
    const pro = await account('professional', 'Synthetic tracking professional');
    const otherCustomer = await account('customer');
    const otherPro = await account('professional');
    const support = await account('support', 'Synthetic support');
    await admin.query("INSERT INTO marketplace.pro_profiles(owner,locality,radius_km,visit_fee_paise,available) VALUES($1,'hadapsar',15,24900,true)", [pro.id]);
    const b = await booking(customer.id, pro.id);
    const loc = (lat = 18.51, lng = 73.86) => ({ lat, lng, accuracy: 20 });

    // 1. Nothing is accepted before "On my way"; afterwards one point every few seconds at most.
    assert.equal((await pro.call(`/pro/bookings/${b.id}/location`, loc())).body.error, 'tracking_closed');
    assert.equal((await pro.call(`/pro/bookings/${b.id}/on-the-way`, {})).status, 200);
    assert.equal((await pro.call(`/pro/bookings/${b.id}/location`, { lat: 95, lng: 0 })).status, 400);
    assert.equal((await pro.call(`/pro/bookings/${b.id}/location`, loc())).status, 202);
    assert.equal((await pro.call(`/pro/bookings/${b.id}/location`, loc())).body.error, 'too_fast');
    assert.equal((await otherPro.call(`/pro/bookings/${b.id}/location`, loc(18.6, 73.9))).body.error, 'tracking_closed');
    assert.equal((await customer.call(`/pro/bookings/${b.id}/location`, loc())).status, 403);

    // 2. Only the booking's customer and professional can read it; everyone else gets 404.
    const seen = await customer.call(`/bookings/${b.id}/track`);
    assert.equal(seen.status, 200);
    assert.equal(seen.body.live, true);
    assert.equal(seen.body.point.source, 'device');
    assert.equal(seen.body.area.name, 'Kothrud');
    assert.equal(typeof seen.body.etaMinutes, 'number');
    // A real device point is never sent to a router: straight-line distance, no route.
    assert.deepEqual([seen.body.distanceKind, seen.body.route], ['straight', null]);
    assert.equal(seen.body.demoTools, undefined, 'the customer is not told about demo tools');
    assert.equal((await pro.call(`/bookings/${b.id}/track`)).body.demoTools, true);
    for (const outsider of [otherCustomer, otherPro, support]) {
      assert.equal((await outsider.call(`/bookings/${b.id}/track`)).status, 404);
      assert.equal((await outsider.listen(`/bookings/${b.id}/track/stream`)).status, 404);
    }
    const { rows: [timeline] } = await admin.query("SELECT count(*)::int AS n FROM marketplace.booking_events WHERE booking=$1 AND event='Sharing live location until arrival'", [b.id]);
    assert.equal(timeline.n, 1);

    // 3. Simulated travel needs DEMO_TOOLS and is stored and shown as simulated.
    assert.equal((await pro.call(`/pro/bookings/${b.id}/simulate-travel`, {}, plain.base)).body.error, 'demo_only');
    const watch = await customer.listen(`/bookings/${b.id}/track/stream`);
    assert.equal(watch.status, 200);
    assert.match(watch.type ?? '', /text\/event-stream/);
    await watch.until(() => watch.events.length >= 1);
    assert.equal(watch.events[0]!.event, 'track');
    assert.equal((await pro.call(`/pro/bookings/${b.id}/simulate-travel`, {})).status, 202);
    await watch.until(() => watch.events.filter((e) => (e.data.point as { source?: string } | null)?.source === 'simulated').length >= 3);
    // 4. "Arrived" ends the stream; after that no point is accepted or shown.
    assert.equal((await pro.call(`/pro/bookings/${b.id}/arrived`, {})).status, 200);
    await watch.until(() => watch.ended() && watch.events.some((e) => e.event === 'end'));
    await watch.close();
    const after = await customer.call(`/bookings/${b.id}/track`);
    assert.deepEqual([after.body.live, after.body.point, after.body.trail.length], [false, null, 0]);
    await new Promise((w) => setTimeout(w, 400));
    const { rows: [simulated] } = await admin.query("SELECT count(*)::int AS n, count(*) FILTER (WHERE source<>'simulated')::int AS device FROM marketplace.worker_locations WHERE booking=$1", [b.id]);
    const settled = simulated.n;
    await new Promise((w) => setTimeout(w, 400));
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM marketplace.worker_locations WHERE booking=$1', [b.id])).rows[0].n, settled, 'the simulation stopped at arrival');
    assert.equal(simulated.device, 1);
    // 5. Streaming stops for good once the job starts.
    assert.equal((await pro.call(`/pro/bookings/${b.id}/start`, { code: '4321' })).status, 200);
    assert.equal((await pro.call(`/pro/bookings/${b.id}/location`, loc())).body.error, 'tracking_closed');
    const late = await customer.listen(`/bookings/${b.id}/track/stream`);
    await late.until(() => late.ended());
    assert.deepEqual(late.events.map((e) => e.event), ['track', 'end']);
    assert.equal((late.events[0]!.data as { status: string }).status, 'InProgress');

    // 5b. With a router, the simulated ride follows the road route: only the two public area
    // centres are sent, the distance is measured along the road, and the page gets the route.
    const ride = await booking(customer.id, pro.id);
    const { rows: centres } = await admin.query("SELECT slug,lat,lng FROM marketplace.localities WHERE slug IN ('hadapsar','kothrud')");
    const centre = new Map(centres.map((c) => [c.slug as string, `${Number(c.lng)},${Number(c.lat)}`]));
    assert.equal((await pro.call(`/pro/bookings/${ride.id}/on-the-way`, {}, routed.base)).status, 200);
    const started = await pro.call(`/pro/bookings/${ride.id}/simulate-travel`, {}, routed.base);
    assert.deepEqual([started.status, started.body.road, started.body.steps], [202, true, 40]);
    assert.equal(asked.length, 1);
    assert.match(asked[0]!, new RegExp(`/route/v1/driving/${centre.get('hadapsar')!.replace(/\./g, '\\.')};${centre.get('kothrud')!.replace(/\./g, '\\.')}\\?`), 'only the two area centres are sent');
    await new Promise((w) => setTimeout(w, 700));
    const onRoad = (await customer.call(`/bookings/${ride.id}/track`, undefined, routed.base)).body;
    assert.equal(onRoad.point.source, 'simulated');
    assert.equal(onRoad.distanceKind, 'road');
    assert.equal(onRoad.route.path.length, 4);
    assert(onRoad.route.index >= 0 && onRoad.route.index < 4);
    assert.equal(typeof onRoad.etaMinutes, 'number');
    assert.equal((await pro.call(`/pro/bookings/${ride.id}/arrived`, {}, routed.base)).status, 200);
    assert.equal((await customer.call(`/bookings/${ride.id}/track`, undefined, routed.base)).body.route, null);
    assert.equal(asked.length, 1, 'one routing request per ride');

    // 6. Points older than 24 hours are deleted; newer ones stay.
    const old = await booking(customer.id, pro.id, { status: 'Closed' });
    await admin.query(
      `INSERT INTO marketplace.worker_locations(booking,professional,lat,lng,accuracy_m,source,recorded_at) VALUES
       ($1,$2,18.5,73.8,15,'device',now()-interval '25 hours'),($1,$2,18.5,73.8,15,'device',now()-interval '23 hours')`,
      [old.id, pro.id],
    );
    assert((await purgeLocations(pool)) >= 1);
    const { rows: kept } = await admin.query("SELECT recorded_at > now()-interval '24 hours' AS fresh FROM marketplace.worker_locations WHERE booking=$1", [old.id]);
    assert.deepEqual(kept.map((k) => k.fresh), [true]);

    // 7. AI-04 location jumps: two separate accurate device jumps (each followed by staying put)
    // flag; one GPS spike out and back counts once and does not; inaccurate or simulated never do.
    const jumper = await account('professional', 'Synthetic jumper');
    const spike = await account('professional', 'Synthetic GPS spike');
    const shaky = await account('professional', 'Synthetic weak GPS');
    const demoPro = await account('professional', 'Synthetic demo');
    // Latitudes 30 s apart; 0.05° is about 5.5 km, roughly 660 km/h.
    const points = async (who: string, lats: number[], accuracy: number | null, source: string) => {
      const j = await booking(customer.id, who, { status: 'Closed' });
      for (const [k, lat] of lats.entries())
        await admin.query(
          `INSERT INTO marketplace.worker_locations(booking,professional,lat,lng,accuracy_m,source,recorded_at)
           VALUES($1,$2,$3,73.80,$4,$5,now()-make_interval(secs => $6::int))`,
          [j.id, who, lat, accuracy, source, (lats.length - k) * 30],
        );
    };
    await points(jumper.id, [18.5, 18.55, 18.5501, 18.5, 18.5001], 15, 'device');
    await points(spike.id, [18.5, 18.5001, 18.55, 18.5002, 18.5003], 15, 'device');
    await points(shaky.id, [18.5, 18.55, 18.5501, 18.5, 18.5001], 900, 'device');
    await points(demoPro.id, [18.5, 18.55, 18.5501, 18.5, 18.5001], null, 'simulated');
    await fraudTick(pool);
    const { rows: signals } = await admin.query("SELECT subject,severity,evidence FROM marketplace.fraud_signals WHERE rule='location_jump' AND subject=ANY($1::uuid[])", [[jumper.id, spike.id, shaky.id, demoPro.id]]);
    assert.deepEqual(signals.map((s) => s.subject), [jumper.id]);
    assert.equal(signals[0].evidence.count, 2);
    assert(signals[0].evidence.fastestKmh > 500);
    assert(!JSON.stringify(signals[0].evidence).match(/"lat|"lng|73\.8/), 'no coordinates in the evidence');
    const { rows: [account_] } = await admin.query('SELECT enabled FROM accounts WHERE id=$1', [jumper.id]);
    assert.equal(account_.enabled, true, 'nobody is suspended by a signal');

    // 8. Earnings from closed bookings only, by week; waiting work separate; history with published reviews.
    const earner = await account('professional', 'Synthetic earner');
    const cash = await booking(customer.id, earner.id, { status: 'Closed' });
    await admin.query("UPDATE marketplace.bookings SET closed_at=now(),payment_method='cash',payment_status='Paid' WHERE id=$1", [cash.id]);
    await admin.query(
      `INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval) VALUES
       ($1,'labour','Approved work',2,10000,'Approved'),($1,'material','Pending part',1,5000,'Pending'),($1,'material','Declined part',1,7000,'Declined')`,
      [cash.id],
    );
    const upi = await booking(customer.id, earner.id, { status: 'Closed' });
    await admin.query("UPDATE marketplace.bookings SET closed_at=now()-interval '35 days',payment_method='upi-simulated',payment_status='Paid' WHERE id=$1", [upi.id]);
    await booking(customer.id, earner.id, { status: 'PaymentDue' });
    await booking(customer.id, earner.id, { status: 'Disputed' });
    await booking(customer.id, earner.id, { status: 'Accepted' });
    await admin.query("INSERT INTO marketplace.reviews(booking,customer,professional,rating,comment,created_at) VALUES($1,$2,$3,5,'Neat work',now()-interval '3 days')", [upi.id, customer.id, earner.id]);
    await admin.query("INSERT INTO marketplace.reviews(booking,customer,professional,rating,comment) VALUES($1,$2,$3,2,'Not yet published')", [cash.id, customer.id, earner.id]);
    const week = await earner.call('/pro/earnings?period=week');
    assert.equal(week.status, 200);
    assert.equal(week.body.buckets.length, 12);
    assert.deepEqual([week.body.current.jobs, week.body.current.totalPaise, week.body.current.cashPaise], [1, 24900 + 20000, 24900 + 20000]);
    assert.deepEqual([week.body.allTime.jobs, week.body.allTime.totalPaise], [2, 24900 + 20000 + 24900]);
    assert.deepEqual([week.body.waiting.jobs, week.body.waiting.totalPaise, week.body.disputedJobs, week.body.commissionPaise], [1, 24900, 1, 0]);
    const month = await earner.call('/pro/earnings?period=month');
    assert.equal(month.body.buckets.reduce((n: number, k: { totalPaise: number }) => n + k.totalPaise, 0), 24900 + 20000 + 24900);
    assert.equal((await earner.call('/pro/earnings?period=year')).status, 400);
    assert.equal((await customer.call('/pro/earnings')).status, 403);
    const history = await earner.call('/pro/history?size=5');
    assert.deepEqual(history.body.jobs.map((j: { status: string }) => j.status).sort(), ['Closed', 'Closed', 'Disputed', 'PaymentDue']);
    const byId = new Map(history.body.jobs.map((j: { id: string }) => [j.id, j]));
    assert.equal((byId.get(upi.id) as { review: { rating: number } }).review.rating, 5);
    assert.equal((byId.get(cash.id) as { review: unknown }).review, null, 'a review is shown only once published');
    assert.deepEqual(history.body.reviews, { count: 1, average: 5 });

    // 9. Rollback withdraws access and deletes the location points (they may not outlive 24 hours).
    migrate('down-extensions');
    await assert.rejects(pool.query('SELECT 1 FROM marketplace.worker_locations LIMIT 1'));
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM marketplace.worker_locations')).rows[0].n, 0);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM marketplace.bookings WHERE id=$1', [b.id])).rows[0].n, 1);
    migrate('up');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM marketplace.worker_locations')).rows[0].n, 0);
  } finally {
    for (const s of servers) {
      s.closeAllConnections();
      await new Promise<void>((r) => s.close(() => r()));
    }
    await pool.end();
    await admin.end();
  }
});
