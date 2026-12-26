CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE sources (
  id text PRIMARY KEY,
  title text NOT NULL,
  version integer NOT NULL CHECK(version>0),
  state text NOT NULL CHECK(state IN ('published','staged','withdrawn'))
);
CREATE TABLE source_versions (
  source_id text REFERENCES sources(id),
  version integer NOT NULL,
  url text NOT NULL,
  locator text NOT NULL,
  checked date NOT NULL,
  rights text NOT NULL CHECK(rights IN ('link_only','index_allowed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(source_id,version)
);
ALTER TABLE sources ADD CONSTRAINT active_version FOREIGN KEY(id,version)
  REFERENCES source_versions(source_id,version) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE standards (
  id text PRIMARY KEY,
  designation text UNIQUE NOT NULL,
  title_en text NOT NULL,
  title_hi text NOT NULL,
  aliases text NOT NULL,
  source_id text REFERENCES sources(id) NOT NULL
);
CREATE TABLE interactions (
  id uuid PRIMARY KEY,
  intent text NOT NULL, outcome text NOT NULL,
  evidence jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX interactions_expiry ON interactions(created_at);
CREATE TABLE feedback (
  id uuid PRIMARY KEY, interaction_id uuid REFERENCES interactions(id) ON DELETE CASCADE,
  reason text NOT NULL, resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(interaction_id,reason)
);
CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor text NOT NULL,
  action text NOT NULL, subject text NOT NULL, reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Reserved for material with explicit indexing rights. Link-only sources never get vectors.
CREATE TABLE passages (
  source_id text NOT NULL, version integer NOT NULL, locator text NOT NULL,
  body text NOT NULL, embedding vector(384),
  PRIMARY KEY(source_id,version,locator),
  FOREIGN KEY(source_id,version) REFERENCES source_versions(source_id,version)
);
CREATE FUNCTION require_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM source_versions WHERE source_id=NEW.source_id
    AND version=NEW.version AND rights='index_allowed') THEN
    RAISE EXCEPTION 'No indexing permission';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_grant BEFORE INSERT OR UPDATE ON passages
  FOR EACH ROW EXECUTE FUNCTION require_grant();
