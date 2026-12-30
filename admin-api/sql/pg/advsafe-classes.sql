-- Advance Safe class schedules (the dates, venue, language and fee of each run of a course).
-- Idempotent. Run after advsafe-content.sql.

CREATE TABLE IF NOT EXISTS as_class (
  id BIGSERIAL PRIMARY KEY,
  course_slug TEXT NOT NULL DEFAULT '',
  course_name TEXT NOT NULL,
  dates JSONB NOT NULL DEFAULT '[]'::jsonb,
  assessment JSONB NOT NULL DEFAULT '[]'::jsonb,
  venue TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  fee_excl_gst NUMERIC(10,2),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS as_class_course_idx ON as_class (course_slug);
