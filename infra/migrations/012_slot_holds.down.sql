-- Offline rollback keeps every hold row; it only withdraws runtime access.
REVOKE ALL ON marketplace.slot_holds FROM skillsetu_v2_app;
