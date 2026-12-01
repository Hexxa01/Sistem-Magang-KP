CREATE TABLE itineraries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date BETWEEN start_date AND start_date + 30),
  notes text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 1
);
CREATE INDEX itineraries_owner ON itineraries(user_id,start_date DESC,id);
CREATE TABLE itinerary_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  itinerary_id uuid NOT NULL REFERENCES itineraries ON DELETE CASCADE,
  visit_date date NOT NULL,
  UNIQUE(itinerary_id,visit_date)
);
CREATE TABLE itinerary_items (
  day_id uuid NOT NULL REFERENCES itinerary_days ON DELETE CASCADE,
  position integer NOT NULL CHECK(position >= 0),
  destination_id uuid NOT NULL REFERENCES destinations,
  visit_time time NOT NULL,
  duration_minutes integer NOT NULL CHECK(duration_minutes BETWEEN 1 AND 1440),
  notes text NOT NULL,
  PRIMARY KEY(day_id,position)
);
CREATE INDEX itinerary_destinations ON itinerary_items(destination_id);
