-- Offline rollback keeps every row and column added by 013; it only withdraws runtime access.
-- The PaymentDue status and the new booking columns stay so no booking becomes unreadable.
REVOKE ALL ON marketplace.reliability_events, marketplace.customer_ratings, marketplace.rework_claims FROM skillsetu_v2_app;
REVOKE UPDATE(rating, comment, tags, edited_at) ON marketplace.reviews FROM skillsetu_v2_app;
REVOKE ALL ON marketplace.published_reviews FROM skillsetu_v2_app;
