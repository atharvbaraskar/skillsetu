import { readFile } from 'node:fs/promises';
import { database, transaction } from './database.ts';
const pool = database();
try {
  await transaction(pool, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(755431003)');
    await db.query('SELECT PostGIS_Version()');
    const {
      rows: [state],
    } = await db.query(
      "SELECT to_regnamespace('identity_v3') AS live,to_regnamespace('identity_v3_archived') AS archive",
    );
    const {
      rows: [onboard],
    } = await db.query(
      "SELECT to_regnamespace('onboarding') AS live,to_regnamespace('onboarding_archived') AS archive",
    );
    const {rows:[review]}=await db.query("SELECT to_regnamespace('verification') AS live,to_regnamespace('verification_archived') AS archive");
    const {rows:[market]}=await db.query("SELECT to_regnamespace('marketplace') AS live,to_regnamespace('marketplace_archived') AS archive");
    // Additive marketplace extensions (005+). Each up file is idempotent and is
    // replayed on every "up"; each down file only withdraws runtime access.
    const extensions = [
      { table: 'marketplace.addresses', up: () => readFile('infra/migrations/005_addresses.up.sql', 'utf8'), down: () => readFile('infra/migrations/005_addresses.down.sql', 'utf8') },
      { table: 'marketplace.notification_reads', up: () => readFile('infra/migrations/006_notifications.up.sql', 'utf8'), down: () => readFile('infra/migrations/006_notifications.down.sql', 'utf8') },
      { table: 'marketplace.complaints', up: () => readFile('infra/migrations/007_booking_care.up.sql', 'utf8'), down: () => readFile('infra/migrations/007_booking_care.down.sql', 'utf8') },
      { table: 'marketplace.settings', up: () => readFile('infra/migrations/008_settings.up.sql', 'utf8'), down: () => readFile('infra/migrations/008_settings.down.sql', 'utf8') },
      { table: 'marketplace.services', up: () => readFile('infra/migrations/009_catalogue.up.sql', 'utf8'), down: () => readFile('infra/migrations/009_catalogue.down.sql', 'utf8') },
      { table: 'marketplace.weekly_hours', up: () => readFile('infra/migrations/010_availability.up.sql', 'utf8'), down: () => readFile('infra/migrations/010_availability.down.sql', 'utf8') },
      { table: 'marketplace.offers', up: () => readFile('infra/migrations/011_offers.up.sql', 'utf8'), down: () => readFile('infra/migrations/011_offers.down.sql', 'utf8') },
      { table: 'marketplace.slot_holds', up: () => readFile('infra/migrations/012_slot_holds.up.sql', 'utf8'), down: () => readFile('infra/migrations/012_slot_holds.down.sql', 'utf8') },
      { table: 'marketplace.tickets', up: () => readFile('infra/migrations/014_tickets.up.sql', 'utf8'), down: () => readFile('infra/migrations/014_tickets.down.sql', 'utf8') },
      { table: 'marketplace.rework_claims', up: () => readFile('infra/migrations/013_policies.up.sql', 'utf8'), down: () => readFile('infra/migrations/013_policies.down.sql', 'utf8') },
      { table: 'verification.document_signatures', up: () => readFile('infra/migrations/015_document_analysis.up.sql', 'utf8'), down: () => readFile('infra/migrations/015_document_analysis.down.sql', 'utf8') },
      { table: 'marketplace.trust_snapshots', up: () => readFile('infra/migrations/016_trust.up.sql', 'utf8'), down: () => readFile('infra/migrations/016_trust.down.sql', 'utf8') },
      { table: 'marketplace.fraud_signals', up: () => readFile('infra/migrations/017_fraud.up.sql', 'utf8'), down: () => readFile('infra/migrations/017_fraud.down.sql', 'utf8') },
      { table: 'verification.video_reviews', up: () => readFile('infra/migrations/018_video_review.up.sql', 'utf8'), down: () => readFile('infra/migrations/018_video_review.down.sql', 'utf8') },
      { table: 'marketplace.worker_locations', up: () => readFile('infra/migrations/019_tracking.up.sql', 'utf8'), down: () => readFile('infra/migrations/019_tracking.down.sql', 'utf8') },
      { table: 'marketplace.booking_messages', up: () => readFile('infra/migrations/020_chat.up.sql', 'utf8'), down: () => readFile('infra/migrations/020_chat.down.sql', 'utf8') },
      { table: 'marketplace.payments', up: () => readFile('infra/migrations/021_payments.up.sql', 'utf8'), down: () => readFile('infra/migrations/021_payments.down.sql', 'utf8') },
      { table: 'identity_v3.account_actions', up: () => readFile('infra/migrations/022_staff_ops.up.sql', 'utf8'), down: () => readFile('infra/migrations/022_staff_ops.down.sql', 'utf8') },
      { table: 'identity_v3.throttle', up: () => readFile('infra/migrations/023_performance.up.sql', 'utf8'), down: () => readFile('infra/migrations/023_performance.down.sql', 'utf8') },
    ];
    if (['down','down-onboarding','down-verification','down-marketplace','down-extensions'].includes(process.argv[2])) {
      if (market.live)
        for (const ext of [...extensions].reverse()) {
          const {rows:[t]} = await db.query('SELECT to_regclass($1) AS live', [ext.table]);
          if (t.live) await db.query(await ext.down());
        }
      if (process.argv[2] === 'down-extensions') return;
      if(market.live) await db.query(await readFile('infra/migrations/004_marketplace.down.sql','utf8'));
      if(process.argv[2]==='down-marketplace')return;
      if(review.live) await db.query(await readFile('infra/migrations/003_verification.down.sql','utf8'));
      if(process.argv[2]==='down-verification')return;
      if (onboard.live)
        await db.query(
          await readFile('infra/migrations/002_onboarding.down.sql', 'utf8'),
        );
      if (process.argv[2] === 'down-onboarding') return;
      if (state.live)
        await db.query(
          await readFile('infra/migrations/001_identity.down.sql', 'utf8'),
        );
      return;
    }
    if (process.argv[2] && process.argv[2] !== 'up') throw Error();
    if (!state.live && state.archive)
      await db.query('ALTER SCHEMA identity_v3_archived RENAME TO identity_v3');
    else if (!state.live)
      await db.query(
        await readFile('infra/migrations/001_identity.up.sql', 'utf8'),
      );
    const password = process.env.RUNTIME_DB_PASSWORD;
    if (!password || password.length < 32) throw Error();
    const exists = await db.query(
      "SELECT 1 FROM pg_roles WHERE rolname='skillsetu_v2_app'",
    );
    if (!exists.rowCount) await db.query('CREATE ROLE skillsetu_v2_app LOGIN');
    await db.query("SELECT set_config('skillsetu.runtime_password',$1,true)", [
      password,
    ]);
    await db.query(
      "DO $$ BEGIN EXECUTE format('ALTER ROLE skillsetu_v2_app PASSWORD %L',current_setting('skillsetu.runtime_password')); END $$",
    );
    await db.query(`GRANT USAGE ON SCHEMA identity_v3 TO skillsetu_v2_app;
      GRANT SELECT, INSERT, UPDATE ON identity_v3.accounts TO skillsetu_v2_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON identity_v3.sessions,identity_v3.challenges,identity_v3.throttle TO skillsetu_v2_app;
      GRANT INSERT ON identity_v3.auth_audit,identity_v3.consent_logs TO skillsetu_v2_app;
      GRANT SELECT ON identity_v3.service_categories TO skillsetu_v2_app;`);
    if (!onboard.live && onboard.archive)
      await db.query('ALTER SCHEMA onboarding_archived RENAME TO onboarding');
    else if (!onboard.live)
      await db.query(
        await readFile('infra/migrations/002_onboarding.up.sql', 'utf8'),
      );
    if (!review.live && review.archive) {
      await db.query('ALTER SCHEMA verification_archived RENAME TO verification');
      await db.query('GRANT USAGE ON SCHEMA verification TO skillsetu_v2_app');
    } else if (!review.live) await db.query(await readFile('infra/migrations/003_verification.up.sql','utf8'));
    if (!market.live && market.archive) {
      await db.query('ALTER SCHEMA marketplace_archived RENAME TO marketplace');
      await db.query('GRANT USAGE ON SCHEMA marketplace TO skillsetu_v2_app');
    } else if (!market.live) await db.query(await readFile('infra/migrations/004_marketplace.up.sql','utf8'));
    for (const ext of extensions) await db.query(await ext.up());
  });
  console.log('Identity migration complete');
} catch {
  console.error('Identity migration failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
