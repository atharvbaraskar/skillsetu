-- 009 Service catalogue and price cards (PRODUCT_BLUEPRINT §7.1).
-- Each trade has a published visit-charge band; each professional's own charge
-- must sit inside it. Each trade has common jobs with an indicative labour price
-- and a minimum labour charge. The seeded prices are placeholders chosen by the
-- team for the academic pilot, not market data, and are shown as "indicative,
-- set by SkillSetu staff for the pilot". Staff edit them in the console.
-- Idempotent: replayed on every "up"; rows already present are never overwritten.

CREATE TABLE IF NOT EXISTS marketplace.trade_fees (
  trade text PRIMARY KEY REFERENCES identity_v3.service_categories(slug),
  visit_min_paise integer NOT NULL CHECK (visit_min_paise BETWEEN 0 AND 500000),
  visit_max_paise integer NOT NULL CHECK (visit_max_paise BETWEEN 0 AND 500000),
  updated_by uuid REFERENCES identity_v3.accounts(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (visit_min_paise <= visit_max_paise)
);

CREATE TABLE IF NOT EXISTS marketplace.services (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 60),
  trade text NOT NULL REFERENCES identity_v3.service_categories(slug),
  name_en text NOT NULL CHECK (length(name_en) BETWEEN 2 AND 80),
  name_hi text NOT NULL CHECK (length(name_hi) BETWEEN 2 AND 80),
  name_mr text NOT NULL CHECK (length(name_mr) BETWEEN 2 AND 80),
  -- fixed: the labour price is the price. from: the work may cost more after inspection.
  price_kind text NOT NULL CHECK (price_kind IN ('fixed','from')),
  labour_paise integer NOT NULL CHECK (labour_paise BETWEEN 0 AND 10000000),
  min_labour_paise integer NOT NULL CHECK (min_labour_paise BETWEEN 0 AND 10000000),
  typical_minutes integer NOT NULL CHECK (typical_minutes BETWEEN 10 AND 960),
  active boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 100,
  updated_by uuid REFERENCES identity_v3.accounts(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (min_labour_paise <= labour_paise)
);
CREATE INDEX IF NOT EXISTS services_trade ON marketplace.services(trade, active, sort);

-- Every staff edit of a band or a price card, with the old and new values and a reason.
CREATE TABLE IF NOT EXISTS marketplace.catalogue_audit (
  id bigserial PRIMARY KEY,
  entity text NOT NULL CHECK (entity IN ('trade_fee','service')),
  entity_key text NOT NULL,
  old_value jsonb,
  new_value jsonb NOT NULL,
  changed_by uuid NOT NULL REFERENCES identity_v3.accounts(id),
  reason text NOT NULL CHECK (length(reason) BETWEEN 5 AND 300),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalogue_audit_entity ON marketplace.catalogue_audit(entity, entity_key, changed_at DESC);

INSERT INTO marketplace.trade_fees (trade, visit_min_paise, visit_max_paise) VALUES
  ('electrician', 14900, 29900),
  ('plumber', 14900, 29900),
  ('carpenter', 14900, 29900),
  ('painter', 19900, 39900),
  ('ac-technician', 19900, 39900),
  ('appliance-technician', 19900, 34900),
  ('mechanic', 14900, 29900),
  ('mason', 19900, 39900)
ON CONFLICT (trade) DO NOTHING;

INSERT INTO marketplace.services (slug, trade, name_en, name_hi, name_mr, price_kind, labour_paise, min_labour_paise, typical_minutes, sort) VALUES
  ('fan-installation', 'electrician', 'Ceiling fan installation', 'सीलिंग फ़ैन लगाना', 'सीलिंग फॅन बसवणे', 'fixed', 24900, 24900, 45, 10),
  ('switch-socket-replacement', 'electrician', 'Switch or socket replacement', 'स्विच या सॉकेट बदलना', 'स्विच किंवा सॉकेट बदलणे', 'fixed', 9900, 9900, 20, 20),
  ('light-fitting', 'electrician', 'Light fitting', 'लाइट फ़िटिंग', 'दिवा बसवणे', 'fixed', 14900, 14900, 30, 30),
  ('wiring-fault', 'electrician', 'Wiring fault finding', 'वायरिंग की खराबी ढूँढना', 'वायरिंगमधील बिघाड शोधणे', 'from', 29900, 29900, 60, 40),
  ('tap-replacement', 'plumber', 'Tap replacement', 'नल बदलना', 'नळ बदलणे', 'fixed', 14900, 14900, 30, 10),
  ('leak-repair', 'plumber', 'Pipe leak repair', 'पाइप का रिसाव ठीक करना', 'पाईप गळती दुरुस्ती', 'from', 19900, 19900, 45, 20),
  ('drain-unblocking', 'plumber', 'Drain unblocking', 'नाली की रुकावट खोलना', 'तुंबलेली मोरी मोकळी करणे', 'from', 29900, 29900, 45, 30),
  ('flush-tank-repair', 'plumber', 'Flush tank repair', 'फ़्लश टैंक की मरम्मत', 'फ्लश टाकी दुरुस्ती', 'fixed', 24900, 24900, 40, 40),
  ('hinge-repair', 'carpenter', 'Door or cupboard hinge repair', 'दरवाज़े या अलमारी का कब्ज़ा ठीक करना', 'दार किंवा कपाटाचे बिजागर दुरुस्ती', 'fixed', 14900, 14900, 30, 10),
  ('lock-fitting', 'carpenter', 'Door lock fitting', 'दरवाज़े का ताला लगाना', 'दाराला कुलूप बसवणे', 'fixed', 24900, 24900, 45, 20),
  ('furniture-assembly', 'carpenter', 'Furniture assembly', 'फ़र्नीचर जोड़ना', 'फर्निचर जोडणी', 'from', 39900, 39900, 90, 30),
  ('wall-touch-up', 'painter', 'Wall patch and touch-up', 'दीवार की मरम्मत और टच-अप', 'भिंतीची डागडुजी आणि टच-अप', 'from', 99900, 99900, 180, 10),
  ('single-wall-painting', 'painter', 'One wall repaint', 'एक दीवार की पुताई', 'एका भिंतीचे रंगकाम', 'from', 149900, 149900, 300, 20),
  ('ac-service', 'ac-technician', 'Split AC service', 'स्प्लिट एसी सर्विस', 'स्प्लिट एसी सर्व्हिस', 'fixed', 49900, 49900, 60, 10),
  ('ac-gas-check', 'ac-technician', 'AC cooling check and gas top-up', 'एसी कूलिंग जाँच और गैस भरना', 'एसी कूलिंग तपासणी आणि गॅस भरणे', 'from', 149900, 149900, 90, 20),
  ('ac-installation', 'ac-technician', 'Split AC installation', 'स्प्लिट एसी लगाना', 'स्प्लिट एसी बसवणे', 'fixed', 129900, 129900, 150, 30),
  ('washing-machine-repair', 'appliance-technician', 'Washing machine repair', 'वॉशिंग मशीन की मरम्मत', 'वॉशिंग मशीन दुरुस्ती', 'from', 34900, 34900, 60, 10),
  ('fridge-repair', 'appliance-technician', 'Refrigerator repair', 'फ़्रिज की मरम्मत', 'फ्रीज दुरुस्ती', 'from', 39900, 39900, 60, 20),
  ('microwave-repair', 'appliance-technician', 'Microwave repair', 'माइक्रोवेव की मरम्मत', 'मायक्रोवेव्ह दुरुस्ती', 'from', 29900, 29900, 45, 30),
  ('two-wheeler-service', 'mechanic', 'Two-wheeler general service', 'दोपहिया की सामान्य सर्विस', 'दुचाकीची सामान्य सर्व्हिस', 'fixed', 59900, 59900, 120, 10),
  ('puncture-repair', 'mechanic', 'Puncture repair', 'पंक्चर ठीक करना', 'पंक्चर काढणे', 'fixed', 9900, 9900, 30, 20),
  ('battery-jump-start', 'mechanic', 'Battery jump-start', 'बैटरी जंप-स्टार्ट', 'बॅटरी जंप-स्टार्ट', 'fixed', 24900, 24900, 30, 30),
  ('tile-replacement', 'mason', 'Broken tile replacement', 'टूटी टाइल बदलना', 'फुटलेली टाइल बदलणे', 'from', 39900, 39900, 90, 10),
  ('crack-filling', 'mason', 'Wall crack filling', 'दीवार की दरार भरना', 'भिंतीतील भेग भरणे', 'from', 49900, 49900, 120, 20),
  ('plaster-repair', 'mason', 'Small plaster repair', 'छोटी प्लास्टर मरम्मत', 'लहान प्लास्टर दुरुस्ती', 'from', 69900, 69900, 180, 30)
ON CONFLICT (slug) DO NOTHING;

GRANT SELECT ON marketplace.trade_fees, marketplace.services TO skillsetu_v2_app;
GRANT UPDATE(visit_min_paise, visit_max_paise, updated_by, updated_at) ON marketplace.trade_fees TO skillsetu_v2_app;
GRANT INSERT ON marketplace.services TO skillsetu_v2_app;
GRANT UPDATE(name_en, name_hi, name_mr, price_kind, labour_paise, min_labour_paise, typical_minutes, active, sort, updated_by, updated_at) ON marketplace.services TO skillsetu_v2_app;
GRANT SELECT, INSERT ON marketplace.catalogue_audit TO skillsetu_v2_app;
GRANT USAGE ON SEQUENCE marketplace.catalogue_audit_id_seq TO skillsetu_v2_app;
