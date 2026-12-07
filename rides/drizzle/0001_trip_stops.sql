ALTER TABLE trips ADD COLUMN stops TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(stops) AND json_type(stops) = 'array');
