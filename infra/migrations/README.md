# Identity migration and recovery

Compose runs the migration container after PostGIS becomes healthy. The application uses the restricted skillsetu_v2_app login. The migrator alone receives the database administrator credential. Version 001 runs in one transaction under an advisory lock. Replaying it preserves accounts, consent and audit records. Eight trade categories are seeded without personal data.

Before an upgrade, take a custom-format pg_dump of the v2 database and store it outside the repository. Validate it with pg_restore on a separate database. The integration script accepts -BackupPath to exercise a restore inside a disposable PostGIS container.

The down migration renames identity_v3 to identity_v3_archived. Use it only during an approved maintenance window with the API stopped. It takes accounts offline and preserves the records. Running the up migration again restores the archived schema. Run the Compose migrate service with the command node services/api/dist/migrate.mjs down or up. Never point the migrator at the legacy cluster.
