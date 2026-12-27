-- Facts taken from the BIS listing rows. Earlier releases keep NULL here.
ALTER TABLE product_index ADD COLUMN category text;
ALTER TABLE product_index ADD COLUMN notice jsonb;
CREATE INDEX product_category ON product_index(category,title_en);

-- Laboratory recognition changes often, so every LIMS source is due after 30 days.
CREATE OR REPLACE FUNCTION review_until(source_key text, checked_on date)
RETURNS date LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT checked_on + CASE WHEN source_key LIKE 'lims%' THEN 30 ELSE 90 END
$$;
