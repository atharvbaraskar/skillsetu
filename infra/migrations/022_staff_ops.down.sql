-- Offline rollback keeps every account action, visit, flag and new skill or locality row. It removes
-- the approval guard and withdraws runtime access to the new tables, columns and the audit view.
DROP TRIGGER IF EXISTS physical_check_guard ON onboarding.claims;
REVOKE ALL ON identity_v3.account_actions, verification.site_visits, marketplace.audit_log FROM skillsetu_v2_app;
REVOKE UPDATE (physical_check) ON marketplace.trade_fees FROM skillsetu_v2_app;
REVOKE INSERT, UPDATE ON onboarding.skills FROM skillsetu_v2_app;
REVOKE INSERT, UPDATE ON marketplace.localities FROM skillsetu_v2_app;
