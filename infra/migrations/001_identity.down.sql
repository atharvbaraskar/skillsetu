-- Offline rollback preserves all rows. The migration runner can restore this schema.
ALTER SCHEMA identity_v3 RENAME TO identity_v3_archived;
