-- Offline rollback keeps every setting and every audit row; it only withdraws
-- runtime access. Running "up" again restores access with the same values.
REVOKE ALL ON marketplace.settings_audit FROM skillsetu_v2_app;
REVOKE ALL ON SEQUENCE marketplace.settings_audit_id_seq FROM skillsetu_v2_app;
REVOKE ALL ON marketplace.settings FROM skillsetu_v2_app;
