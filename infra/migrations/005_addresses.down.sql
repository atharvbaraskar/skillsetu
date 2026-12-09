-- Offline rollback keeps every saved address; it only withdraws runtime access.
-- Running the up migration again restores access.
REVOKE ALL ON marketplace.addresses FROM skillsetu_v2_app;
