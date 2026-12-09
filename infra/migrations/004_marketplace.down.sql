-- Offline rollback preserves all rows. Running the up migration again restores the schema.
REVOKE USAGE ON SCHEMA marketplace FROM skillsetu_v2_app;
ALTER SCHEMA marketplace RENAME TO marketplace_archived;
