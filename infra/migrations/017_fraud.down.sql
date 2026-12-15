-- Offline rollback keeps every signal, staff action and threshold; it only withdraws runtime access.
REVOKE ALL ON marketplace.fraud_signals, marketplace.fraud_actions FROM skillsetu_v2_app;
