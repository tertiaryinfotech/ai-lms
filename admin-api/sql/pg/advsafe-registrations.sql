-- Advance Safe course registrations made on the storefront (payment is not taken online yet).
-- Idempotent. Run after advsafe-classes.sql.

CREATE TABLE IF NOT EXISTS as_registration (
  id BIGSERIAL PRIMARY KEY,
  class_id BIGINT,
  course_slug TEXT NOT NULL DEFAULT '',
  course_name TEXT NOT NULL DEFAULT '',
  class_dates TEXT NOT NULL DEFAULT '',
  sponsorship TEXT NOT NULL DEFAULT 'self',
  company_name TEXT NOT NULL DEFAULT '',
  company_uen TEXT NOT NULL DEFAULT '',
  company_existing BOOLEAN NOT NULL DEFAULT TRUE,
  contact_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  trainees JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'cancelled')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS as_registration_class_idx ON as_registration (class_id);
