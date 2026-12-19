// Service catalogue, price cards and platform settings (PRODUCT_BLUEPRINT §7.1, §7.12).
// Reading is public: prices and policy numbers are shown to everyone before booking.
// Editing is for super_admin only (§7.11), needs a reason, and writes an audit row
// in the same transaction as the change.
import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { can, type Permission } from './permissions.ts';
import { transaction } from './database.ts';
import { OnboardingError as ApiError } from './onboarding.ts';

type Actor = { id: string; role: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const reason = z.string().trim().min(5).max(300);
const paise = z.number().int().min(0).max(10000000);
const serviceSlug = z.string().regex(/^[a-z0-9-]{2,60}$/).refine((s) => !s.startsWith('-') && !s.endsWith('-') && !s.includes('--'));
const tradeSlug = z.string().regex(/^[a-z][a-z-]{1,39}$/);
const name = z.string().trim().min(2).max(80);

type ServiceRow = {
  slug: string; trade: string; name_en: string; name_hi: string; name_mr: string; price_kind: 'fixed' | 'from';
  labour_paise: number; min_labour_paise: number; typical_minutes: number; active: boolean; sort: number; updated_at: Date;
};
const service = (s: ServiceRow) => ({
  slug: s.slug, trade: s.trade, name: { en: s.name_en, hi: s.name_hi, mr: s.name_mr }, priceKind: s.price_kind,
  labourPaise: s.labour_paise, minLabourPaise: s.min_labour_paise, typicalMinutes: s.typical_minutes,
  active: s.active, sort: s.sort, updatedAt: s.updated_at,
});

/** The professional's visit charge must sit inside the trade bands of every trade they offer. */
export async function visitFeeAllowed(pool: pg.Pool | pg.PoolClient, owner: string, feePaise: number) {
  const { rows } = await pool.query(
    `SELECT f.trade, f.visit_min_paise, f.visit_max_paise FROM marketplace.trade_fees f
     WHERE f.trade IN (SELECT DISTINCT s.trade FROM verification.eligible_skills e JOIN onboarding.skills s ON s.slug=e.skill WHERE e.owner=$1)`,
    [owner],
  );
  return rows.every((r) => feePaise >= r.visit_min_paise && feePaise <= r.visit_max_paise);
}

export function catalogue({ pool, actor }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor> }) {
  const router = express.Router();
  const allowed = (permission: Permission) => async (req: Request) => {
    const a = await actor(req);
    if (!can(a.role, permission)) fail(403, 'role_denied');
    return a;
  };
  const admin = allowed('catalogue.manage');
  const settingsEditor = allowed('settings.edit');
  async function read(includeInactive: boolean) {
    const [fees, services, settings] = await Promise.all([
      pool.query('SELECT trade,visit_min_paise,visit_max_paise,physical_check,updated_at FROM marketplace.trade_fees ORDER BY trade'),
      pool.query<ServiceRow>(`SELECT * FROM marketplace.services ${includeInactive ? '' : 'WHERE active'} ORDER BY trade,sort,name_en`),
      pool.query("SELECT value FROM marketplace.settings WHERE key='platform_fee_paise'"),
    ]);
    return {
      trades: fees.rows.map((f) => ({
        trade: f.trade, visitMinPaise: f.visit_min_paise, visitMaxPaise: f.visit_max_paise, physicalCheck: f.physical_check, updatedAt: f.updated_at,
        services: services.rows.filter((s) => s.trade === f.trade).map(service),
      })),
      platformFeePaise: settings.rows[0]?.value ?? 0,
      // Shown next to every price: these are not market rates.
      basis: 'indicative_pilot',
    };
  }

  // ---------- public ----------
  router.get('/catalogue', async (_req, res) => {
    res.json(await read(false));
  });
  router.get('/settings', async (_req, res) => {
    // Fraud-rule thresholds are staff-only: publishing them would show how to stay under them.
    const { rows } = await pool.query("SELECT key,value,unit FROM marketplace.settings WHERE left(key,6)<>'fraud_' ORDER BY key");
    res.json({ settings: rows });
  });

  // ---------- staff (super_admin) ----------
  router.get('/staff/catalogue', async (req, res) => {
    await admin(req);
    const [base, skills, localities] = await Promise.all([
      read(true),
      pool.query('SELECT slug,trade,service,label,instruction,active FROM onboarding.skills ORDER BY trade,label'),
      pool.query(
        `SELECT l.slug,l.name,l.city,l.lat,l.lng,l.active,
           (SELECT count(*) FROM marketplace.pro_profiles p WHERE p.locality=l.slug)::int AS professionals,
           (SELECT count(*) FROM marketplace.bookings b WHERE b.locality=l.slug)::int AS bookings
         FROM marketplace.localities l ORDER BY l.name`),
    ]);
    res.json({ ...base, skills: skills.rows, localities: localities.rows });
  });

  // Physical verification before a skill in this trade can be confirmed (FR-14/15).
  router.patch('/staff/catalogue/trades/:trade/physical-check', async (req, res) => {
    const a = await admin(req);
    const trade = tradeSlug.parse(req.params.trade);
    const d = z.strictObject({ required: z.boolean(), reason }).parse(req.body);
    await transaction(pool, async (db) => {
      const { rows: [old] } = await db.query('SELECT physical_check FROM marketplace.trade_fees WHERE trade=$1 FOR UPDATE', [trade]);
      if (!old) fail(404, 'unknown_trade');
      await db.query('UPDATE marketplace.trade_fees SET physical_check=$2 WHERE trade=$1', [trade, d.required]);
      await db.query(
        `INSERT INTO marketplace.catalogue_audit(entity,entity_key,old_value,new_value,changed_by,reason) VALUES('physical_check',$1,$2,$3,$4,$5)`,
        [trade, { required: old.physical_check }, { required: d.required }, a.id, d.reason],
      );
    });
    res.json({ trade, physicalCheck: d.required });
  });

  // Skills a professional can apply for. Retired, never deleted: claims and approvals keep them.
  const skillSlug = z.string().regex(/^[a-z0-9-]{3,40}$/).refine((v) => !v.startsWith('-') && !v.endsWith('-') && !v.includes('--'));
  const skillText = { label: z.string().trim().min(2).max(60), instruction: z.string().trim().min(10).max(300) };
  router.post('/staff/catalogue/skills', async (req, res) => {
    const a = await admin(req);
    const d = z.strictObject({ slug: skillSlug, trade: tradeSlug, service: z.string().trim().min(2).max(60), ...skillText, reason }).parse(req.body);
    const created = await transaction(pool, async (db) => {
      const { rows: [t] } = await db.query('SELECT 1 FROM identity_v3.service_categories WHERE slug=$1', [d.trade]);
      if (!t) fail(400, 'unknown_trade');
      const { rows: [k] } = await db.query(
        'INSERT INTO onboarding.skills(slug,trade,service,label,instruction) VALUES($1,$2,$3,$4,$5) ON CONFLICT (slug) DO NOTHING RETURNING slug,trade,service,label,instruction,active',
        [d.slug, d.trade, d.service, d.label, d.instruction],
      );
      if (!k) fail(409, 'skill_exists');
      await db.query(`INSERT INTO marketplace.catalogue_audit(entity,entity_key,old_value,new_value,changed_by,reason) VALUES('skill',$1,NULL,$2,$3,$4)`, [d.slug, k, a.id, d.reason]);
      return k;
    });
    res.status(201).json(created);
  });
  router.patch('/staff/catalogue/skills/:slug', async (req, res) => {
    const a = await admin(req);
    const slug = skillSlug.parse(req.params.slug);
    const d = z.strictObject({ ...skillText, active: z.boolean(), reason }).parse(req.body);
    const updated = await transaction(pool, async (db) => {
      const { rows: [old] } = await db.query('SELECT slug,trade,service,label,instruction,active FROM onboarding.skills WHERE slug=$1 FOR UPDATE', [slug]);
      if (!old) fail(404, 'unknown_skill');
      const { rows: [k] } = await db.query(
        'UPDATE onboarding.skills SET label=$2,instruction=$3,active=$4 WHERE slug=$1 RETURNING slug,trade,service,label,instruction,active',
        [slug, d.label, d.instruction, d.active],
      );
      await db.query(`INSERT INTO marketplace.catalogue_audit(entity,entity_key,old_value,new_value,changed_by,reason) VALUES('skill',$1,$2,$3,$4,$5)`, [slug, old, k, a.id, d.reason]);
      return k;
    });
    res.json(updated);
  });

  // Pune localities. Centres must fall inside the Pune metropolitan area; retired areas keep their history.
  const localitySlug = z.string().regex(/^[a-z][a-z-]{1,39}$/);
  const place = {
    name: z.string().trim().min(2).max(60),
    lat: z.number().min(18.3).max(18.85),
    lng: z.number().min(73.6).max(74.15),
  };
  router.post('/staff/catalogue/localities', async (req, res) => {
    const a = await admin(req);
    const d = z.strictObject({ slug: localitySlug, ...place, reason }).parse(req.body);
    const created = await transaction(pool, async (db) => {
      const { rows: [l] } = await db.query(
        'INSERT INTO marketplace.localities(slug,name,lat,lng) VALUES($1,$2,$3,$4) ON CONFLICT (slug) DO NOTHING RETURNING slug,name,city,lat,lng,active',
        [d.slug, d.name, d.lat, d.lng],
      );
      if (!l) fail(409, 'locality_exists');
      await db.query(`INSERT INTO marketplace.catalogue_audit(entity,entity_key,old_value,new_value,changed_by,reason) VALUES('locality',$1,NULL,$2,$3,$4)`, [d.slug, l, a.id, d.reason]);
      return l;
    });
    res.status(201).json(created);
  });
  router.patch('/staff/catalogue/localities/:slug', async (req, res) => {
    const a = await admin(req);
    const slug = localitySlug.parse(req.params.slug);
    const d = z.strictObject({ ...place, active: z.boolean(), reason }).parse(req.body);
    const updated = await transaction(pool, async (db) => {
      const { rows: [old] } = await db.query('SELECT slug,name,city,lat,lng,active FROM marketplace.localities WHERE slug=$1 FOR UPDATE', [slug]);
      if (!old) fail(404, 'unknown_locality');
      const { rows: [l] } = await db.query(
        'UPDATE marketplace.localities SET name=$2,lat=$3,lng=$4,active=$5 WHERE slug=$1 RETURNING slug,name,city,lat,lng,active',
        [slug, d.name, d.lat, d.lng, d.active],
      );
      await db.query(`INSERT INTO marketplace.catalogue_audit(entity,entity_key,old_value,new_value,changed_by,reason) VALUES('locality',$1,$2,$3,$4,$5)`, [slug, old, l, a.id, d.reason]);
      return l;
    });
    res.json(updated);
  });
  router.get('/staff/catalogue/audit', async (req, res) => {
    await admin(req);
    const { rows } = await pool.query(
      `SELECT c.id,c.entity,c.entity_key,c.old_value,c.new_value,c.reason,c.changed_at,a.display_name AS changed_by
       FROM marketplace.catalogue_audit c JOIN identity_v3.accounts a ON a.id=c.changed_by ORDER BY c.changed_at DESC LIMIT 100`,
    );
    res.json({ audit: rows.map((r) => ({ ...r, id: String(r.id) })) });
  });
  router.patch('/staff/catalogue/trades/:trade', async (req, res) => {
    const a = await admin(req);
    const trade = tradeSlug.parse(req.params.trade);
    const d = z.strictObject({ visitMinPaise: paise.max(500000), visitMaxPaise: paise.max(500000), reason }).parse(req.body);
    if (d.visitMinPaise > d.visitMaxPaise) fail(400, 'band_inverted');
    const outside = await transaction(pool, async (db) => {
      const { rows: [old] } = await db.query('SELECT visit_min_paise,visit_max_paise FROM marketplace.trade_fees WHERE trade=$1 FOR UPDATE', [trade]);
      if (!old) fail(404, 'unknown_trade');
      await db.query('UPDATE marketplace.trade_fees SET visit_min_paise=$2,visit_max_paise=$3,updated_by=$4,updated_at=now() WHERE trade=$1', [trade, d.visitMinPaise, d.visitMaxPaise, a.id]);
      await db.query(
        `INSERT INTO marketplace.catalogue_audit(entity,entity_key,old_value,new_value,changed_by,reason) VALUES('trade_fee',$1,$2,$3,$4,$5)`,
        [trade, { visitMinPaise: old.visit_min_paise, visitMaxPaise: old.visit_max_paise }, { visitMinPaise: d.visitMinPaise, visitMaxPaise: d.visitMaxPaise }, a.id, d.reason],
      );
      // Professionals whose current charge is now outside the band keep it until they
      // next edit their profile; staff see how many are affected.
      const { rows: [n] } = await db.query(
        `SELECT count(DISTINCT p.owner)::int AS n FROM marketplace.pro_profiles p
         JOIN verification.eligible_skills e ON e.owner=p.owner JOIN onboarding.skills s ON s.slug=e.skill
         WHERE s.trade=$1 AND (p.visit_fee_paise<$2 OR p.visit_fee_paise>$3)`,
        [trade, d.visitMinPaise, d.visitMaxPaise],
      );
      return n.n as number;
    });
    res.json({ trade, visitMinPaise: d.visitMinPaise, visitMaxPaise: d.visitMaxPaise, professionalsOutsideBand: outside });
  });
  const serviceBody = z.strictObject({
    name: z.strictObject({ en: name, hi: name, mr: name }),
    priceKind: z.enum(['fixed', 'from']),
    labourPaise: paise,
    minLabourPaise: paise,
    typicalMinutes: z.number().int().min(10).max(960),
    sort: z.number().int().min(0).max(10000).default(100),
    active: z.boolean().default(true),
    reason,
  });
  router.post('/staff/catalogue/services', async (req, res) => {
    const a = await admin(req);
    const d = serviceBody.extend({ slug: serviceSlug, trade: tradeSlug }).parse(req.body);
    if (d.minLabourPaise > d.labourPaise) fail(400, 'minimum_above_price');
    const created = await transaction(pool, async (db) => {
      const { rows: [t] } = await db.query('SELECT 1 FROM marketplace.trade_fees WHERE trade=$1', [d.trade]);
      if (!t) fail(400, 'unknown_trade');
      const { rows: [s] } = await db.query<ServiceRow>(
        `INSERT INTO marketplace.services(slug,trade,name_en,name_hi,name_mr,price_kind,labour_paise,min_labour_paise,typical_minutes,sort,active,updated_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (slug) DO NOTHING RETURNING *`,
        [d.slug, d.trade, d.name.en, d.name.hi, d.name.mr, d.priceKind, d.labourPaise, d.minLabourPaise, d.typicalMinutes, d.sort, d.active, a.id],
      );
      if (!s) fail(409, 'service_exists');
      await db.query(
        `INSERT INTO marketplace.catalogue_audit(entity,entity_key,old_value,new_value,changed_by,reason) VALUES('service',$1,NULL,$2,$3,$4)`,
        [d.slug, service(s!), a.id, d.reason],
      );
      return service(s!);
    });
    res.status(201).json(created);
  });
  router.patch('/staff/catalogue/services/:slug', async (req, res) => {
    const a = await admin(req);
    const slug = serviceSlug.parse(req.params.slug);
    const d = serviceBody.parse(req.body);
    if (d.minLabourPaise > d.labourPaise) fail(400, 'minimum_above_price');
    const updated = await transaction(pool, async (db) => {
      const { rows: [old] } = await db.query<ServiceRow>('SELECT * FROM marketplace.services WHERE slug=$1 FOR UPDATE', [slug]);
      if (!old) fail(404, 'unknown_service');
      const { rows: [s] } = await db.query<ServiceRow>(
        `UPDATE marketplace.services SET name_en=$2,name_hi=$3,name_mr=$4,price_kind=$5,labour_paise=$6,min_labour_paise=$7,
         typical_minutes=$8,sort=$9,active=$10,updated_by=$11,updated_at=now() WHERE slug=$1 RETURNING *`,
        [slug, d.name.en, d.name.hi, d.name.mr, d.priceKind, d.labourPaise, d.minLabourPaise, d.typicalMinutes, d.sort, d.active, a.id],
      );
      await db.query(
        `INSERT INTO marketplace.catalogue_audit(entity,entity_key,old_value,new_value,changed_by,reason) VALUES('service',$1,$2,$3,$4,$5)`,
        [slug, service(old!), service(s!), a.id, d.reason],
      );
      return service(s!);
    });
    res.json(updated);
  });
  router.patch('/staff/settings/:key', async (req, res) => {
    const a = await settingsEditor(req);
    const key = z.string().regex(/^[a-z][a-z0-9_]{2,60}$/).parse(req.params.key);
    const d = z.strictObject({ value: z.number().int().min(0).max(100000000), reason }).parse(req.body);
    const out = await transaction(pool, async (db) => {
      const { rows: [old] } = await db.query('SELECT value,min_value,max_value,unit FROM marketplace.settings WHERE key=$1 FOR UPDATE', [key]);
      if (!old) fail(404, 'unknown_setting');
      if (d.value < old.min_value || d.value > old.max_value) fail(400, 'setting_out_of_range');
      await db.query('UPDATE marketplace.settings SET value=$2,updated_by=$3,updated_at=now() WHERE key=$1', [key, d.value, a.id]);
      await db.query('INSERT INTO marketplace.settings_audit(key,old_value,new_value,changed_by,reason) VALUES($1,$2,$3,$4,$5)', [key, old.value, d.value, a.id, d.reason]);
      return { key, value: d.value, unit: old.unit };
    });
    res.json(out);
  });
  return router;
}
