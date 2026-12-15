-- Offline rollback keeps every signature and review; it only withdraws runtime access.
-- The widened fraud rule list is left in place so existing signals stay valid.
REVOKE ALL ON verification.video_signatures, verification.video_reviews FROM skillsetu_v2_app;
