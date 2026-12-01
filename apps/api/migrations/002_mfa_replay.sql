ALTER TABLE users ADD COLUMN mfa_last_step bigint;
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX notifications_user ON notifications(user_id,created_at DESC);
