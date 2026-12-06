-- Library search: include tags in the ranked full-text index (FR-11)
CREATE FUNCTION oa_tags_text(tags TEXT[]) RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT coalesce(array_to_string(tags, ' '), '') $$;

ALTER TABLE items DROP COLUMN search_vector;
ALTER TABLE items ADD COLUMN search_vector TSVECTOR GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(creator, '')), 'B') ||
  setweight(to_tsvector('english', oa_tags_text(tags)), 'B') ||
  setweight(to_tsvector('english', coalesce(description, '')), 'C')
) STORED;
CREATE INDEX items_search_idx ON items USING GIN (search_vector);

ALTER TABLE items ADD COLUMN mime TEXT;
ALTER TABLE items ADD COLUMN original_filename TEXT;
ALTER TABLE items ADD COLUMN published_at TIMESTAMPTZ;
CREATE INDEX items_published_idx ON items (status, published_at DESC);
CREATE INDEX items_views_idx ON items (status, view_count DESC);

-- Per-day counters for "Trending this week" and admin statistics (FR-06, FR-27)
CREATE TABLE item_daily_stats (
  item_id   BIGINT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  day       DATE NOT NULL DEFAULT current_date,
  views     INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, day)
);
