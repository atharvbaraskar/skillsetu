-- Offline rollback keeps every band, price card and audit row; it only withdraws
-- runtime access. Running "up" again restores access with the same values.
REVOKE ALL ON marketplace.catalogue_audit FROM skillsetu_v2_app;
REVOKE ALL ON SEQUENCE marketplace.catalogue_audit_id_seq FROM skillsetu_v2_app;
REVOKE ALL ON marketplace.services FROM skillsetu_v2_app;
REVOKE ALL ON marketplace.trade_fees FROM skillsetu_v2_app;
