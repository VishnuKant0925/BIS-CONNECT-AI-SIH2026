CREATE TABLE passkey_challenges (
  id uuid PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('create','login')),
  challenge text NOT NULL, account uuid NOT NULL,
  expires timestamptz NOT NULL DEFAULT now()+interval '3 minutes'
);
CREATE INDEX challenge_expiry ON passkey_challenges(expires);
CREATE TABLE accounts (
  id uuid PRIMARY KEY, credential_id text NOT NULL UNIQUE, public_key text NOT NULL,
  signature_counter bigint NOT NULL CHECK(signature_counter>=0), created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private_sessions (
  digest char(64) PRIMARY KEY, owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires timestamptz NOT NULL DEFAULT now()+interval '30 minutes'
);
CREATE INDEX sessions_expiry ON private_sessions(expires);
CREATE TABLE saved_cases (
  id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  listing_id text NOT NULL, release integer NOT NULL, variant text NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cases_owner ON saved_cases(owner_id,created DESC);
ALTER TABLE audit_events ADD COLUMN principal uuid;
ALTER TABLE source_versions ADD COLUMN staged_by uuid;
