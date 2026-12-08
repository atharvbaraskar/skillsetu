CREATE SCHEMA identity_v3;
SET LOCAL search_path TO identity_v3, public;

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL CHECK (email = lower(email)),
  phone text UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('customer','professional','super_admin','verifier','support','finance')),
  enabled boolean NOT NULL DEFAULT true,
  email_verified boolean NOT NULL DEFAULT false,
  phone_verified boolean NOT NULL DEFAULT false,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 100),
  totp_cipher text,
  last_totp_step bigint NOT NULL DEFAULT -1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role IN ('customer','professional') AND phone IS NOT NULL AND totp_cipher IS NULL)
      OR (role NOT IN ('customer','professional') AND totp_cipher IS NOT NULL))
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_account ON sessions(account_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE challenges (
  account_id uuid NOT NULL REFERENCES accounts(id),
  purpose text NOT NULL CHECK (purpose IN ('email','phone','reset')),
  digest text NOT NULL,
  expires_at timestamptz NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  PRIMARY KEY(account_id,purpose)
);
CREATE TABLE throttle (
  bucket text PRIMARY KEY, count integer NOT NULL, until_time timestamptz NOT NULL
);
CREATE INDEX throttle_expiry ON throttle(until_time);
CREATE TABLE consent_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  notice_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid REFERENCES accounts(id),
  event text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_audit_account ON auth_audit(account_id,created_at);
CREATE TABLE service_categories (
  slug text PRIMARY KEY, name text NOT NULL
);
INSERT INTO service_categories VALUES ('electrician','Electrical'),('plumber','Plumbing'),
 ('carpenter','Carpentry'),('painter','Painting'),('ac-technician','AC service'),
 ('mechanic','Mechanic'),('mason','Masonry'),('appliance-technician','Appliance repair');
