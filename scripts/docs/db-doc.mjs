// Writes docs/DATABASE_DOCUMENTATION.md from a live, fully migrated database, so the document always
// matches the schema. Run through scripts/docs/make-db-doc.sh (a disposable PostGIS container).
// Reads only the catalogue (information_schema and pg_catalog); never reads table contents.
import pg from 'pg';
import { writeFileSync } from 'node:fs';

const SCHEMAS = ['identity_v3', 'onboarding', 'verification', 'marketplace'];
const pool = new pg.Pool();
const q = async (sql, params = []) => (await pool.query(sql, params)).rows;
const migrations = (await import('node:fs')).readdirSync('infra/migrations').filter((f) => f.endsWith('.up.sql')).sort();

const tables = await q(
  `SELECT c.relnamespace::regnamespace::text AS schema, c.relname AS name, c.relkind AS kind, c.relpersistence AS persistence
   FROM pg_class c WHERE c.relnamespace::regnamespace::text = ANY($1) AND c.relkind IN ('r','v','p') ORDER BY 1,2`, [SCHEMAS]);
const columns = await q(
  `SELECT table_schema AS schema, table_name AS t, column_name AS name, data_type AS type, udt_name, is_nullable='YES' AS nullable, column_default AS def
   FROM information_schema.columns WHERE table_schema = ANY($1) ORDER BY table_schema, table_name, ordinal_position`, [SCHEMAS]);
const constraints = await q(
  `SELECT n.nspname AS schema, cl.relname AS t, co.conname AS name, co.contype AS type, pg_get_constraintdef(co.oid) AS def
   FROM pg_constraint co JOIN pg_class cl ON cl.oid=co.conrelid JOIN pg_namespace n ON n.oid=cl.relnamespace
   WHERE n.nspname = ANY($1) ORDER BY 1,2,4,3`, [SCHEMAS]);
const indexes = await q(
  `SELECT schemaname AS schema, tablename AS t, indexname AS name, indexdef AS def FROM pg_indexes WHERE schemaname = ANY($1) ORDER BY 1,2,3`, [SCHEMAS]);
const triggers = await q(
  `SELECT n.nspname AS schema, c.relname AS t, tg.tgname AS name, p.proname AS fn
   FROM pg_trigger tg JOIN pg_class c ON c.oid=tg.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=tg.tgfoid
   WHERE NOT tg.tgisinternal AND n.nspname = ANY($1) ORDER BY 1,2,3`, [SCHEMAS]);
const grants = await q(
  `SELECT table_schema AS schema, table_name AS t, string_agg(DISTINCT privilege_type, ', ' ORDER BY privilege_type) AS privs
   FROM information_schema.role_table_grants WHERE grantee='skillsetu_v2_app' AND table_schema = ANY($1) GROUP BY 1,2`, [SCHEMAS]);
const postgis = (await q('SELECT PostGIS_Version() AS v'))[0].v;
const server = (await q('SHOW server_version'))[0].server_version;

const key = (s, t) => `${s}.${t}`;
const by = (rows) => rows.reduce((m, r) => m.set(key(r.schema, r.t), [...(m.get(key(r.schema, r.t)) ?? []), r]), new Map());
const cols = by(columns), cons = by(constraints), idx = by(indexes), trg = by(triggers);
const grantOf = new Map(grants.map((g) => [key(g.schema, g.t), g.privs]));
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const typeOf = (c) => (c.type === 'USER-DEFINED' || c.type === 'ARRAY' ? c.udt_name.replace(/^_/, '') + (c.type === 'ARRAY' ? '[]' : '') : c.type);

const lines = [];
lines.push('# Database documentation', '');
lines.push(`Generated from a freshly migrated database by \`bash scripts/docs/make-db-doc.sh\` (${migrations.length} migrations, ${migrations[0]} to ${migrations.at(-1)}). PostgreSQL ${server.split(' ')[0]}, PostGIS ${postgis.split(' ')[0]}. Do not edit by hand: change a migration and regenerate.`, '');
lines.push('**Roles.** Migrations run as the owner `skillsetu_v2`. The API connects as `skillsetu_v2_app` with only the privileges listed per table. Staff verification decisions go through the SECURITY DEFINER function `verification.decide`. Migrations only add; every `down` file withdraws access and removes triggers but keeps data.', '');
lines.push('**Personal data.** Accounts hold e-mail, phone and an Argon2id password hash. Session tokens (random 256-bit) are stored only as SHA-256 hashes; one-time codes and problem-text digests are keyed HMAC-SHA-256. Identity numbers are never stored, and only voter ID or driving licence images are accepted (never Aadhaar). Evidence files live encrypted in object storage, not in the database. Live locations (`marketplace.worker_locations`) are deleted after 24 hours. Problem descriptions are stored only as a keyed digest.', '');
lines.push('## Contents', '');
for (const s of SCHEMAS) lines.push(`- **${s}**: ${tables.filter((t) => t.schema === s).map((t) => `[${t.name}](#${(s + t.name).replace(/[^a-z0-9]/g, '')})`).join(', ')}`);
lines.push('');
for (const s of SCHEMAS) {
  lines.push(`## Schema \`${s}\``, '');
  for (const t of tables.filter((x) => x.schema === s)) {
    const k = key(s, t.name);
    lines.push(`<a id="${(s + t.name).replace(/[^a-z0-9]/g, '')}"></a>`, `### ${s}.${t.name}${t.kind === 'v' ? ' (view)' : ''}${t.persistence === 'u' ? ' (unlogged)' : ''}`, '');
    lines.push(`API access: ${grantOf.get(k) ?? 'none'}`, '');
    lines.push('| Column | Type | Null | Default |', '|---|---|---|---|');
    for (const c of cols.get(k) ?? []) lines.push(`| ${c.name} | ${esc(typeOf(c))} | ${c.nullable ? 'yes' : 'no'} | ${esc(c.def ?? '')} |`);
    lines.push('');
    const cs = cons.get(k) ?? [];
    if (cs.length) {
      lines.push('Constraints:', '');
      const label = { p: 'primary key', f: 'foreign key', u: 'unique', c: 'check', x: 'exclusion' };
      for (const c of cs) lines.push(`- ${label[c.type] ?? c.type}: \`${esc(c.def)}\``);
      lines.push('');
    }
    const ix = (idx.get(k) ?? []).filter((i) => !cs.some((c) => c.name === i.name));
    if (ix.length) lines.push('Indexes: ' + ix.map((i) => `\`${esc(i.def.replace(/^CREATE (UNIQUE )?INDEX \S+ ON \S+ USING /, (m, u) => (u ? 'unique ' : '')))}\``).join('; '), '');
    const tg = trg.get(k) ?? [];
    if (tg.length) lines.push('Triggers: ' + tg.map((x) => `\`${x.name}\` → \`${x.fn}()\``).join(', '), '');
  }
}
// ER diagram of the main relations (foreign keys between documented tables).
const fks = constraints.filter((c) => c.type === 'f');
const node = (s, t) => `${s}_${t}`;
lines.push('## Entity relationships (foreign keys)', '', '```mermaid', 'erDiagram');
const seen = new Set();
for (const f of fks) {
  const m = /REFERENCES ([a-z_0-9]+\.)?([a-z_0-9]+)\(/.exec(f.def);
  if (!m) continue;
  const target = (m[1] ? m[1].slice(0, -1) : f.schema === 'identity_v3' ? 'identity_v3' : f.schema) + '.' + m[2];
  const [ts, tt] = target.split('.');
  const edge = `${node(ts, tt)} ||--o{ ${node(f.schema, f.t)}`;
  if (seen.has(edge) || !SCHEMAS.includes(ts)) continue;
  seen.add(edge);
  lines.push(`  ${edge} : "${f.name.replace(/_fkey$/, '').replace(/^[a-z_]+?_/, '')}"`);
}
lines.push('```', '');
writeFileSync('docs/DATABASE_DOCUMENTATION.md', lines.join('\n'));
console.log(`docs/DATABASE_DOCUMENTATION.md: ${tables.length} tables and views, ${columns.length} columns, ${fks.length} foreign keys`);
await pool.end();
