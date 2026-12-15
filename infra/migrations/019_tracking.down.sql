-- Offline rollback withdraws runtime access and keeps every booking, setting and signal.
-- Location points are the one exception: they may never outlive their 24-hour purge, and
-- without runtime access the purge job cannot run, so the rollback deletes them.
DELETE FROM marketplace.worker_locations;
REVOKE ALL ON marketplace.worker_locations FROM skillsetu_v2_app;
