-- Uploaded product images (base64 data), served from /api/images/<id>.
-- The upload endpoint also creates this table if it does not exist yet,
-- so no manual remote migration is required for the feature to work.
CREATE TABLE IF NOT EXISTS product_images (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
