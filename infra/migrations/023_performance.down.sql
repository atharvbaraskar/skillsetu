-- Rollback: counters are written to the write-ahead log again. No data is removed.
DO $$ BEGIN
  IF (SELECT relpersistence FROM pg_class WHERE oid = 'identity_v3.throttle'::regclass) = 'u' THEN
    ALTER TABLE identity_v3.throttle SET LOGGED;
  END IF;
END $$;
