// Phase I performance check: p95 latency for matching and the bookings list under steady load.
// Target: p95 < 300 ms. Runs against a running API (default http://127.0.0.1:4110, a second local
// instance started with raised rate limits so the limiter is still exercised but never rejects).
//   node scripts/perf.mjs [--api http://127.0.0.1:4110] [--seconds 20] [--connections 10]
// It signs in as the demo history customer (synthetic seed data) and prints one JSON line per
// endpoint. No data is written except a sign-in session.
import autocannon from 'autocannon';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const api = arg('api', 'http://127.0.0.1:4110');
const seconds = Number(arg('seconds', '20'));
const connections = Number(arg('connections', '10'));
const origin = 'http://127.0.0.1:3000';
const base = api + '/api/v1/auth';

const login = await fetch(base + '/login', {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' },
  body: JSON.stringify({ email: 'history.demo@skillsetu.local', password: 'DemoHistory123!' }),
});
if (login.status !== 204) throw new Error('demo sign-in failed: ' + login.status);
const cookie = login.headers.get('set-cookie').split(';')[0];

const targets = [
  { name: 'match (GET /market/professionals, plumber, Kothrud)', path: '/market/professionals?trade=plumber&locality=kothrud', headers: { Origin: origin } },
  { name: 'match (GET /market/professionals, electrician, Hadapsar, signed in)', path: '/market/professionals?trade=electrician&locality=hadapsar', headers: { Origin: origin, Cookie: cookie } },
  { name: 'bookings (GET /market/bookings, customer with history)', path: '/market/bookings', headers: { Origin: origin, Cookie: cookie } },
];
const results = [];
for (const t of targets) {
  // A short warm-up so first-request costs (prepared plans, JIT) are not counted.
  await autocannon({ url: base + t.path, headers: t.headers, connections: 2, duration: 3 });
  const r = await autocannon({ url: base + t.path, headers: t.headers, connections, duration: seconds });
  const row = {
    endpoint: t.name, connections, seconds, requests: r.requests.total, non2xx: r.non2xx, errors: r.errors,
    rps: Math.round(r.requests.average), p50: r.latency.p50, p90: r.latency.p90, p97_5: r.latency.p97_5, p99: r.latency.p99, max: r.latency.max,
  };
  results.push(row);
  console.log(JSON.stringify(row));
}
// autocannon reports p90 and p97.5, not p95; p95 lies between them. The check uses p97.5, which is stricter.
const failed = results.filter((r) => r.p97_5 >= 300 || r.non2xx > 0 || r.errors > 0);
console.log(failed.length ? `FAIL: ${failed.map((r) => r.endpoint).join('; ')}` : 'PASS: p97.5 (stricter than p95) under 300 ms for every endpoint, no errors');
process.exitCode = failed.length ? 1 : 0;
