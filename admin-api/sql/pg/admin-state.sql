-- Staff sign-in state shared by every serverless instance (DB_DIALECT=pg). Safe to run twice.
-- Sessions and codes are short-lived; expired rows are removed when they are next read.

CREATE TABLE IF NOT EXISTS admin_session (
  token_digest          CHAR(64) PRIMARY KEY,
  user_id               BIGINT NOT NULL,
  active_role           VARCHAR(32),
  force_password_change BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at            BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_attempt (
  attempt_key  VARCHAR(255) PRIMARY KEY,
  attempts     INTEGER NOT NULL,
  first_at_ms  BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_signin_code (
  email          VARCHAR(255) PRIMARY KEY,
  user_id        BIGINT NOT NULL,
  code_digest    CHAR(64) NOT NULL,
  tries          INTEGER NOT NULL DEFAULT 0,
  expires_at_ms  BIGINT NOT NULL
);
