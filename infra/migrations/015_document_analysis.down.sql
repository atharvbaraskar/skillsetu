-- Offline rollback keeps every finding, heat map key and signature; it only withdraws
-- the runtime access this migration granted.
REVOKE INSERT ON verification.findings FROM skillsetu_v2_app;
REVOKE ALL ON verification.document_signatures FROM skillsetu_v2_app;
REVOKE UPDATE(state, attempts, next_at, updated_at, last_error) ON onboarding.analysis_jobs FROM skillsetu_v2_app;
