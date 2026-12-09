// Local demonstration data. Development only: refuses to run in production and
// needs SEED_DEMO=yes. Every seeded account uses the reserved .demo@skillsetu.local
// domain so it can never be mistaken for a real person. Demo professionals are
// approved through recorded verification events with an explicit "demo seed"
// reason and no uploaded evidence; real professionals must use the onboarding wizard.
import { randomUUID } from 'node:crypto';
import { Secret } from 'otpauth';
import { z } from 'zod';
import { database, transaction } from './database.ts';
import { encryptSeed, hashPassword } from './security.ts';

const env = z
  .object({
    SEED_DEMO: z.literal('yes'),
    AUTH_KEY: z.string().regex(/^[0-9a-f]{64}$/),
    // Compose passes an empty string when the variable is unset; treat that as missing.
    DEMO_STAFF_TOTP_SEED: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^[A-Z2-7]{32,64}$/).optional()),
  })
  .safeParse(process.env);
if (!env.success || process.env.NODE_ENV === 'production') {
  console.error('Demo seeding needs SEED_DEMO=yes and AUTH_KEY, and never runs in production');
  process.exit(1);
}
const key = Buffer.from(env.data.AUTH_KEY, 'hex');
const STAFF = { email: 'admin.demo@skillsetu.local', password: 'DemoAdminPass2026!', name: 'Demo Admin' };
const CUSTOMER = { email: 'customer.demo@skillsetu.local', password: 'DemoCustomer123!', name: 'Aarav Kulkarni', phone: '+919000000001' };
// Past jobs and reviews belong to a separate history account so the demo
// customer starts with an empty booking list.
const HISTORY = { email: 'history.demo@skillsetu.local', password: 'DemoHistory123!', name: 'Neha Joshi', phone: '+919000000002' };
const PRO_PASSWORD = 'DemoWorker123!';
const pros = [
  { name: 'Rahul Patil', skills: ['electrical-tools', 'switch-fitting'], locality: 'kothrud', years: 8, fee: 29900, reviews: [5, 5, 4] },
  { name: 'Kiran Deshmukh', skills: ['electrical-tools'], locality: 'karve-nagar', years: 3, fee: 24900, reviews: [] },
  { name: 'Sanjay Jadhav', skills: ['pipe-fitting', 'tap-washer'], locality: 'baner', years: 11, fee: 34900, reviews: [5, 4] },
  { name: 'Farhan Qureshi', skills: ['tap-washer'], locality: 'kothrud', years: 2, fee: 19900, reviews: [] },
  { name: 'Amit Kulkarni', skills: ['hinge-fitting', 'wood-joint'], locality: 'aundh', years: 6, fee: 29900, reviews: [4] },
  { name: 'Meena Shinde', skills: ['surface-prep', 'paint-finish'], locality: 'hadapsar', years: 9, fee: 39900, reviews: [5, 5] },
  { name: 'Imran Shaikh', skills: ['filter-care', 'ac-parts'], locality: 'viman-nagar', years: 7, fee: 44900, reviews: [4, 5] },
  { name: 'Vikram Joshi', skills: ['filter-care'], locality: 'kothrud', years: 4, fee: 39900, reviews: [] },
  { name: 'Nilesh More', skills: ['appliance-inspection', 'appliance-parts'], locality: 'wakad', years: 5, fee: 34900, reviews: [4] },
  { name: 'Prakash Gaikwad', skills: ['hand-tools', 'tyre-inspection'], locality: 'katraj', years: 12, fee: 24900, reviews: [5] },
  { name: 'Suresh Pawar', skills: ['mortar-joint', 'brick-layout'], locality: 'kharadi', years: 15, fee: 49900, reviews: [] },
];
const PENDING = { name: 'Pooja Wagh', skills: ['switch-fitting', 'electrical-tools'], locality: 'deccan', years: 4 };
const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '.');

const pool = database();
try {
  const seed = env.data.DEMO_STAFF_TOTP_SEED ?? new Secret({ size: 20 }).base32;
  await transaction(pool, async (db) => {
    const exists = async (email: string) => (await db.query('SELECT id FROM identity_v3.accounts WHERE email=$1', [email])).rows[0]?.id as string | undefined;
    let staffId = await exists(STAFF.email);
    if (!staffId) {
      staffId = (
        await db.query('INSERT INTO identity_v3.accounts(email,display_name,password_hash,role,totp_cipher) VALUES($1,$2,$3,$4,$5) RETURNING id', [
          STAFF.email, STAFF.name, await hashPassword(STAFF.password), 'super_admin', encryptSeed(seed, key),
        ])
      ).rows[0].id as string;
      console.log('Created demo staff account ' + STAFF.email);
      console.log('Add this TOTP secret to an authenticator app (or use scripts/demo-staff-code.ps1): ' + seed);
    }
    let customerId = await exists(CUSTOMER.email);
    if (!customerId) {
      customerId = (
        await db.query(
          "INSERT INTO identity_v3.accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified) VALUES($1,$2,$3,'customer',$4,true,true) RETURNING id",
          [CUSTOMER.email, CUSTOMER.phone, await hashPassword(CUSTOMER.password), CUSTOMER.name],
        )
      ).rows[0].id as string;
      await db.query("INSERT INTO identity_v3.consent_logs(account_id,notice_version) VALUES($1,'identity-v1')", [customerId]);
    }
    let historyId = await exists(HISTORY.email);
    if (!historyId) {
      historyId = (
        await db.query(
          "INSERT INTO identity_v3.accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified) VALUES($1,$2,$3,'customer',$4,true,true) RETURNING id",
          [HISTORY.email, HISTORY.phone, await hashPassword(HISTORY.password), HISTORY.name],
        )
      ).rows[0].id as string;
      await db.query("INSERT INTO identity_v3.consent_logs(account_id,notice_version) VALUES($1,'identity-v1')", [historyId]);
    }
    const all = [...pros.map((p) => ({ ...p, pending: false })), { ...PENDING, fee: 29900, reviews: [] as number[], pending: true }];
    for (const [index, p] of all.entries()) {
      const email = slugOf(p.name) + '.demo@skillsetu.local';
      if (await exists(email)) continue;
      const {
        rows: [acc],
      } = await db.query(
        "INSERT INTO identity_v3.accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified) VALUES($1,$2,$3,'professional',$4,true,true) RETURNING id",
        [email, '+9190000001' + String(index).padStart(2, '0'), await hashPassword(PRO_PASSWORD), p.name],
      );
      const owner = acc.id as string;
      const {
        rows: [place],
      } = await db.query('SELECT name FROM marketplace.localities WHERE slug=$1', [p.locality]);
      const profile = {
        city: 'Pune', area: place.name, radiusKm: 10, years: p.years, languages: ['en', 'hi', 'mr'], skills: p.skills,
        hours: [1, 2, 3, 4, 5, 6].map((day) => ({ day, start: 540, end: 1140 })),
      };
      await db.query("INSERT INTO onboarding.cases(owner,draft) VALUES($1,$2)", [owner, profile]);
      await db.query("INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,$2,'onboarding-v1')", [owner, profile]);
      await db.query('INSERT INTO onboarding.claims(owner,revision,skill) SELECT $1,1,unnest($2::text[])', [owner, p.skills]);
      await db.query("UPDATE onboarding.cases SET status='Submitted',revision=1,version=1 WHERE owner=$1", [owner]);
      await db.query("INSERT INTO identity_v3.auth_audit(account_id,event) VALUES($1,'verification_submitted')", [owner]);
      await db.query('INSERT INTO marketplace.pro_profiles(owner,locality,radius_km,visit_fee_paise,available,bio) VALUES($1,$2,10,$3,true,$4)', [
        owner, p.locality, p.fee, `${p.years} years of household work around ${place.name}. Demo profile for local testing.`,
      ]);
      if (p.pending) continue;
      const reason = 'Demo seed: approved for local demonstration only. No evidence was uploaded.';
      const outcomes = p.skills.map((skill) => ({ skill, outcome: 'Confirmed', reason }));
      await db.query("INSERT INTO verification.events(id,owner,revision,actor,role,action,reason,details,base_version) VALUES($1,$2,1,$3,'super_admin','Start',$4,'[]',1)", [randomUUID(), owner, staffId, 'Demo seed: review started']);
      await db.query("UPDATE onboarding.cases SET status='UnderReview',version=2 WHERE owner=$1", [owner]);
      await db.query("INSERT INTO verification.events(id,owner,revision,actor,role,action,reason,details,base_version) VALUES($1,$2,1,$3,'super_admin','Approve',$4,$5,2)", [randomUUID(), owner, staffId, reason, JSON.stringify(outcomes)]);
      await db.query("UPDATE onboarding.claims SET outcome='Confirmed' WHERE owner=$1 AND revision=1", [owner]);
      await db.query("UPDATE onboarding.cases SET status='Approved',version=3,reason=$2 WHERE owner=$1", [owner, reason]);
      const trade = (await db.query('SELECT trade FROM onboarding.skills WHERE slug=$1', [p.skills[0]])).rows[0].trade;
      for (const [n, rating] of p.reviews.entries()) {
        const {
          rows: [b],
        } = await db.query(
          `INSERT INTO marketplace.bookings(ref,customer,professional,trade,skills,problem,address,locality,mode,slot_start,status,estimate_paise,payment_status,payment_method,idempotency_key,created_at)
           VALUES($1,$2,$3,$4,$5,$6,'Demo address, Pune',$7,'scheduled',now()-($8||' days')::interval,'Requested',$9,'Unpaid',NULL,$10,now()-($8||' days')::interval) RETURNING id`,
          ['DM-' + String(index).padStart(2, '0') + n, historyId, owner, trade, p.skills, 'Demo job (seeded history)', p.locality, String(20 + n * 7), p.fee, 'demo-seed-' + owner + '-' + n],
        );
        await db.query("INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval) VALUES($1,'visit','Visit and inspection',1,$2,'Included')", [b.id, p.fee]);
        for (const status of ['Accepted', 'InProgress', 'Completed']) await db.query('UPDATE marketplace.bookings SET status=$2 WHERE id=$1', [b.id, status]);
        await db.query("UPDATE marketplace.bookings SET payment_status='Paid',payment_method='cash',status='Closed' WHERE id=$1", [b.id]);
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,'Seeded demo history',NULL)", [b.id, historyId]);
        await db.query('INSERT INTO marketplace.reviews(booking,customer,professional,rating,comment) VALUES($1,$2,$3,$4,$5)', [
          b.id, historyId, owner, rating, 'Demo review (seeded for local testing).',
        ]);
      }
    }
  });
  console.log('Demo data ready.');
  console.log('Customer: ' + CUSTOMER.email + ' / ' + CUSTOMER.password);
  console.log('Professionals: <first>.<last>.demo@skillsetu.local / ' + PRO_PASSWORD + '  e.g. rahul.patil.demo@skillsetu.local');
  console.log('Staff (admin app, needs TOTP): ' + STAFF.email + ' / ' + STAFF.password);
} catch (error) {
  console.error('Demo seeding failed', (error as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
