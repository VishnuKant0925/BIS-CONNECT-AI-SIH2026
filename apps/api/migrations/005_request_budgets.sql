-- A keyed, per-minute pseudonym is the only client information kept here.
CREATE TABLE request_budgets (
  bucket char(64) PRIMARY KEY,
  hits integer NOT NULL CHECK(hits>0),
  expires_at timestamptz NOT NULL
);
CREATE INDEX request_budgets_expiry ON request_budgets(expires_at);
