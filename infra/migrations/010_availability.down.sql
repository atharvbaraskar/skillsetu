-- Offline rollback keeps every schedule, time-off entry and profile column; it only
-- withdraws runtime access to the new tables. Running "up" again restores access.
REVOKE ALL ON marketplace.time_off FROM skillsetu_v2_app;
REVOKE ALL ON marketplace.weekly_hours FROM skillsetu_v2_app;
