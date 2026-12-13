-- Offline rollback keeps every offer, every booking and its status (including
-- Unassigned); it only withdraws runtime access to the offers. The widened status
-- check and transition rules stay, so no existing row becomes invalid.
REVOKE ALL ON marketplace.offers FROM skillsetu_v2_app;
