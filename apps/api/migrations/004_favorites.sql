CREATE TABLE favorites (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  destination_id uuid NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, destination_id)
);
CREATE INDEX favorites_recent ON favorites(user_id, created_at DESC, destination_id);
CREATE INDEX favorites_destination ON favorites(destination_id);
