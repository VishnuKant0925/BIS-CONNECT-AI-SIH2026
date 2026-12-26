-- An index of project-authored product labels. It contains no source body text.
CREATE TABLE product_releases (
  source_id text NOT NULL,
  version integer NOT NULL,
  snapshot_sha256 char(64) NOT NULL,
  labels_sha256 char(64) NOT NULL,
  model text NOT NULL,
  PRIMARY KEY (source_id,version),
  FOREIGN KEY (source_id,version) REFERENCES source_versions(source_id,version)
);

CREATE TABLE product_index (
  source_id text NOT NULL,
  version integer NOT NULL,
  serial integer NOT NULL CHECK (serial > 0),
  row_sha256 char(64) NOT NULL,
  designation text NOT NULL,
  is_number text NOT NULL,
  part text,
  section text,
  edition text,
  title_en text NOT NULL,
  title_hi text NOT NULL,
  terms text[] NOT NULL,
  embedding vector(384) NOT NULL,
  PRIMARY KEY(source_id,version,serial),
  FOREIGN KEY (source_id,version) REFERENCES product_releases(source_id,version)
);
CREATE INDEX product_exact ON product_index(is_number,part,section,edition);
CREATE INDEX product_terms ON product_index USING gin(terms);
CREATE INDEX product_dense ON product_index USING hnsw(embedding vector_cosine_ops);
CREATE INDEX product_browse ON product_index(title_en,source_id,serial);
ALTER TABLE interactions ADD COLUMN retrieval jsonb;
