-- Offline rollback keeps every help request and message; it only withdraws runtime access.
REVOKE ALL ON marketplace.tickets, marketplace.ticket_messages FROM skillsetu_v2_app;
REVOKE ALL ON SEQUENCE marketplace.ticket_messages_id_seq FROM skillsetu_v2_app;
