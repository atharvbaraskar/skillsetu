-- Performance (Phase I). Idempotent: replayed on every "up".
-- Rate-limit counters are disposable: losing them in a crash only restarts a one-minute window.
-- An UNLOGGED table skips the write-ahead log, so the one or two counter updates made on every
-- API request no longer wait for a disk flush (measured: about 37 ms per update before).
DO $$ BEGIN
  IF (SELECT relpersistence FROM pg_class WHERE oid = 'identity_v3.throttle'::regclass) = 'p' THEN
    ALTER TABLE identity_v3.throttle SET UNLOGGED;
  END IF;
END $$;
