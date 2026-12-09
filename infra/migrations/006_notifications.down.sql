-- Offline rollback keeps the read markers; it only withdraws runtime access.
REVOKE ALL ON marketplace.notification_reads FROM skillsetu_v2_app;
