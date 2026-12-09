-- Offline rollback keeps every report and trip value; it only withdraws runtime
-- access to the reports. The two booking columns stay (they are nullable).
REVOKE ALL ON marketplace.complaints FROM skillsetu_v2_app;
