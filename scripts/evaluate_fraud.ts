// AI-04 evaluation: runs fraud-rules-v1 (services/api/src/fraud.ts) on a database that holds the
// SYNTHETIC scenarios from scripts/make_fraud_scenarios.mjs and compares hits with the labels.
// Use a disposable database (see docs/TEST_REPORT.md), never production data:
//   PGHOST=127.0.0.1 PGPORT=55433 PGUSER=postgres PGDATABASE=... node node_modules/tsx/dist/cli.mjs scripts/evaluate_fraud.ts eval
// Precision and recall are per subject (a person is "hit" by a rule if any signal of that rule
// names them), counted over labelled synthetic subjects only.
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { detect, fraudTick, RULES, thresholds, FRAUD_VERSION } from '../services/api/src/fraud.ts';

const set = process.argv[2] ?? 'eval';
type Label = { subject: string; role: string; kind: string; expected: string[]; note?: string };
const labels: Label[] = JSON.parse(readFileSync(`services/ai/data/fraud_scenarios_${set}-labels.json`, 'utf8')).subjects;
const bySubject = new Map(labels.map((l) => [l.subject, l]));
const pool = new pg.Pool();
const t = await thresholds(pool);
const started = performance.now();
const hits = (await detect(pool, new Date(), t)).filter((h) => bySubject.has(h.subject));
const latencyMs = Math.round(performance.now() - started);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

const perRule = RULES.map(({ rule }) => {
  const predicted = new Set(hits.filter((h) => h.rule === rule).map((h) => h.subject));
  const positives = new Set(labels.filter((l) => l.expected.includes(rule)).map((l) => l.subject));
  const tp = [...predicted].filter((s) => positives.has(s));
  const fp = [...predicted].filter((s) => !positives.has(s));
  const fn = [...positives].filter((s) => !predicted.has(s));
  return {
    rule,
    positives: positives.size,
    flagged: predicted.size,
    truePositives: tp.length,
    precision: predicted.size ? r3(tp.length / predicted.size) : null,
    recall: positives.size ? r3(tp.length / positives.size) : null,
    falsePositives: fp.map((s) => ({ kind: bySubject.get(s)?.kind, note: bySubject.get(s)?.note ?? null })),
    missed: fn.map((s) => ({ kind: bySubject.get(s)?.kind, note: bySubject.get(s)?.note ?? null })),
  };
});
const all = { tp: 0, flagged: 0, positives: 0 };
for (const r of perRule) { all.tp += r.truePositives; all.flagged += r.flagged; all.positives += r.positives; }
const background = labels.filter((l) => l.kind === 'background' || l.kind === 'near-threshold');
const flaggedPeople = new Set(hits.map((h) => h.subject));

// Exercise the job path too: record signals, then run again (must not duplicate).
const first = await fraudTick(pool);
const second = await fraudTick(pool);
await pool.end();

const out = {
  set, synthetic: true, method: FRAUD_VERSION, thresholds: t, labelledSubjects: labels.length,
  perRule,
  overall: { precision: r3(all.tp / Math.max(1, all.flagged)), recall: r3(all.tp / Math.max(1, all.positives)), truePositives: all.tp, flagged: all.flagged, positives: all.positives },
  ordinaryFalseAlarmRate: r3(background.filter((l) => flaggedPeople.has(l.subject)).length / Math.max(1, background.length)),
  ordinarySubjects: background.length,
  detectLatencyMs: latencyMs,
  jobRuns: { first, second },
  isolationForest: 'not attempted: no real event data of useful size (see model card AI-04)',
};
writeFileSync(`services/ai/data/fraud_scenarios_${set}-results.json`, JSON.stringify(out, null, 2) + '\n');
console.table(perRule.map(({ falsePositives, missed, ...r }) => ({ ...r, fpKinds: falsePositives.map((f) => f.kind).join(' '), missedKinds: missed.map((m) => m.kind).join(' ') })));
console.log(JSON.stringify({ overall: out.overall, ordinaryFalseAlarmRate: out.ordinaryFalseAlarmRate, ordinarySubjects: out.ordinarySubjects, detectLatencyMs: latencyMs, jobRuns: out.jobRuns }));
