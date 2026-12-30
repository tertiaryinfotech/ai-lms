-- Advance Safe course catalogue (managed in the admin; read by the storefront later).
-- Own tables: nothing here depends on the Tertiary (Magento-shaped) catalogue tables.
CREATE TABLE IF NOT EXISTS as_course (
  id          BIGSERIAL PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  subtitle    TEXT NOT NULL DEFAULT '',
  category    TEXT NOT NULL CHECK (category IN ('first-aid','fire-safety','traffic-control','workplace-safety','soft-skills')),
  duration    TEXT NOT NULL DEFAULT '',
  enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Course page content (from the storefront's course pages and listing cards).
ALTER TABLE as_course ADD COLUMN IF NOT EXISTS code     TEXT NOT NULL DEFAULT '';
ALTER TABLE as_course ADD COLUMN IF NOT EXISTS fee      TEXT NOT NULL DEFAULT '';
ALTER TABLE as_course ADD COLUMN IF NOT EXISTS excerpt  TEXT NOT NULL DEFAULT '';
ALTER TABLE as_course ADD COLUMN IF NOT EXISTS image    TEXT NOT NULL DEFAULT '';
ALTER TABLE as_course ADD COLUMN IF NOT EXISTS banner   TEXT NOT NULL DEFAULT '';
ALTER TABLE as_course ADD COLUMN IF NOT EXISTS overview TEXT NOT NULL DEFAULT '';
ALTER TABLE as_course ADD COLUMN IF NOT EXISTS outcomes JSONB NOT NULL DEFAULT '[]';
ALTER TABLE as_course ADD COLUMN IF NOT EXISTS outline  JSONB NOT NULL DEFAULT '[]';
