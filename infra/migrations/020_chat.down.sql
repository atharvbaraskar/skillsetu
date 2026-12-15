-- Offline rollback keeps every message, read marker and access record; it only withdraws runtime access.
REVOKE ALL ON marketplace.booking_messages, marketplace.chat_reads, marketplace.chat_access_log FROM skillsetu_v2_app;
