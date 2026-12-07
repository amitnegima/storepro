CREATE TABLE drivers (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE,
  whatsapp TEXT NOT NULL, age INTEGER, experience INTEGER, bio TEXT NOT NULL DEFAULT '',
  photo_version INTEGER, key_hash TEXT NOT NULL, key_version INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('driver', 'operator')),
  driver_id TEXT REFERENCES drivers(id), auth_version TEXT NOT NULL, expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX sessions_expiry ON sessions(expires_at);
--> statement-breakpoint
CREATE INDEX sessions_driver ON sessions(driver_id);
--> statement-breakpoint
CREATE TABLE login_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE vehicles (
  id TEXT PRIMARY KEY, driver_id TEXT NOT NULL REFERENCES drivers(id),
  name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('Max', 'SUV', 'Car')),
  plate TEXT NOT NULL UNIQUE, color TEXT NOT NULL, layout TEXT NOT NULL CHECK (json_valid(layout)),
  ac INTEGER NOT NULL CHECK (ac IN (0, 1)), bags INTEGER NOT NULL CHECK (bags BETWEEN 0 AND 3),
  fares TEXT NOT NULL CHECK (json_valid(fares)), advance INTEGER NOT NULL CHECK (advance >= 0),
  UNIQUE (id, driver_id)
);
--> statement-breakpoint
CREATE INDEX vehicles_driver ON vehicles(driver_id);
--> statement-breakpoint
CREATE TABLE trips (
  id TEXT PRIMARY KEY, driver_id TEXT NOT NULL REFERENCES drivers(id), vehicle_id TEXT NOT NULL,
  layout TEXT NOT NULL CHECK (json_valid(layout)), fares TEXT NOT NULL CHECK (json_valid(fares)),
  town_from TEXT NOT NULL, town_to TEXT NOT NULL, day TEXT NOT NULL,
  pickup TEXT NOT NULL, boarding_at TEXT, fill_rate REAL, advance INTEGER NOT NULL CHECK (advance >= 0),
  policy TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'departed', 'completed', 'cancelled')),
  terms_version INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL,
  FOREIGN KEY (vehicle_id, driver_id) REFERENCES vehicles(id, driver_id),
  UNIQUE (id, driver_id)
);
--> statement-breakpoint
CREATE INDEX trips_public ON trips(status, day, boarding_at);
--> statement-breakpoint
CREATE INDEX trips_driver ON trips(driver_id, day DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX one_active_trip_per_vehicle_and_day ON trips(vehicle_id, day)
WHERE status IN ('open', 'departed');
--> statement-breakpoint
CREATE TABLE bookings (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE,
  trip_id TEXT NOT NULL, driver_id TEXT NOT NULL, passenger TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '',
  seats TEXT NOT NULL CHECK (json_valid(seats)), fare INTEGER NOT NULL CHECK (fare > 0),
  advance INTEGER NOT NULL CHECK (advance >= 0 AND advance <= fare),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  created_at INTEGER NOT NULL, cancelled_at INTEGER, reason TEXT,
  FOREIGN KEY (trip_id, driver_id) REFERENCES trips(id, driver_id),
  UNIQUE (id, trip_id)
);
--> statement-breakpoint
CREATE INDEX bookings_trip ON bookings(trip_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE trip_seats (
  trip_id TEXT NOT NULL REFERENCES trips(id), seat TEXT NOT NULL, row_num INTEGER NOT NULL CHECK (row_num BETWEEN 0 AND 2),
  blocked INTEGER NOT NULL DEFAULT 0 CHECK (blocked IN (0, 1)), booking_id TEXT,
  PRIMARY KEY (trip_id, seat), FOREIGN KEY (booking_id, trip_id) REFERENCES bookings(id, trip_id),
  CHECK (blocked = 0 OR booking_id IS NULL)
);
--> statement-breakpoint
CREATE TRIGGER allocate_booking_seats AFTER INSERT ON bookings
BEGIN
  UPDATE trip_seats SET booking_id = NEW.id
  WHERE trip_id = NEW.trip_id AND blocked = 0 AND booking_id IS NULL
    AND seat IN (SELECT value FROM json_each(NEW.seats));
  SELECT CASE WHEN changes() <> json_array_length(NEW.seats) THEN RAISE(ABORT, 'seat_allocation_conflict') END;
  UPDATE trips SET updated_at = NEW.created_at WHERE id = NEW.trip_id;
END;
--> statement-breakpoint
CREATE TRIGGER release_cancelled_booking AFTER UPDATE OF status ON bookings
WHEN NEW.status = 'cancelled' AND OLD.status = 'confirmed'
BEGIN
  UPDATE trip_seats SET booking_id = NULL WHERE trip_id = NEW.trip_id AND booking_id = NEW.id;
  UPDATE trips SET updated_at = NEW.cancelled_at WHERE id = NEW.trip_id;
END;
--> statement-breakpoint
CREATE TRIGGER cancel_trip_bookings AFTER UPDATE OF status ON trips
WHEN NEW.status = 'cancelled' AND OLD.status <> 'cancelled'
BEGIN
  UPDATE bookings SET status = 'cancelled', cancelled_at = NEW.updated_at, reason = 'trip_cancelled'
  WHERE trip_id = NEW.id AND status = 'confirmed';
END;
--> statement-breakpoint
CREATE TABLE driver_files (
  driver_id TEXT NOT NULL REFERENCES drivers(id), kind TEXT NOT NULL CHECK (kind IN ('photo', 'licence', 'vehicle')),
  mime TEXT NOT NULL, content BLOB NOT NULL, uploaded_at INTEGER NOT NULL,
  PRIMARY KEY (driver_id, kind)
);
