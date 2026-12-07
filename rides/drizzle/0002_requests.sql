CREATE TABLE ride_requests (
  ref TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id), driver_id TEXT NOT NULL REFERENCES drivers(id),
  payload TEXT NOT NULL, created_at INTEGER NOT NULL, receipt TEXT UNIQUE NOT NULL
);
CREATE INDEX requests_by_trip ON ride_requests(trip_id,created_at);
