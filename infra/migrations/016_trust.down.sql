-- Offline rollback keeps every snapshot and dispute outcome; it only withdraws runtime access.
REVOKE ALL ON marketplace.dispute_outcomes, marketplace.trust_snapshots FROM skillsetu_v2_app;
