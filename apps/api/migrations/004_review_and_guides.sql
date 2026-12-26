-- Both API reads and reviewer reminders evaluate the same deadline.
CREATE FUNCTION review_until(source_key text, checked_on date)
RETURNS date LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT checked_on + CASE WHEN source_key = 'limsToys' THEN 30 ELSE 90 END
$$;

CREATE VIEW active_evidence AS
 SELECT s.id,s.title,s.version,v.url,v.locator,v.checked
 FROM sources s JOIN source_versions v ON (s.id,s.version)=(v.source_id,v.version)
 WHERE s.state='published' AND CURRENT_DATE BETWEEN v.checked AND review_until(s.id,v.checked);

-- Original bilingual explanations. Only author-written headings and example questions
-- were embedded, never any text copied from the external reference.
CREATE TABLE service_guides (
  source_id text NOT NULL,
  version integer NOT NULL,
  slug text NOT NULL,
  locator text NOT NULL,
  proof char(64) NOT NULL,
  release_digest char(64) NOT NULL,
  model text NOT NULL,
  title_en text NOT NULL,
  title_hi text NOT NULL,
  body_en text NOT NULL,
  body_hi text NOT NULL,
  phrases text[] NOT NULL,
  embedding vector(384) NOT NULL,
  PRIMARY KEY (source_id,version,slug),
  FOREIGN KEY (source_id,version) REFERENCES source_versions(source_id,version)
);
CREATE INDEX guides_nearest ON service_guides USING hnsw(embedding vector_cosine_ops);
CREATE INDEX case_release ON saved_cases(listing_id,release);
CREATE INDEX evidence_usage ON interactions USING gin(evidence);
CREATE INDEX open_feedback ON feedback(interaction_id) WHERE NOT resolved;
