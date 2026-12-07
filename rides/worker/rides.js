import {indiaDate, indiaTime, nextDate, phoneNumber, routeStops, seatsFor} from '../public/js/domain.js';
import {ApiError, driverGuard, driverGuardArgs, randomToken} from './security.js';

export function text(value, max, optional = false) {
  if (optional && (value === undefined || value === null)) return '';
  if (typeof value !== 'string') throw new ApiError(400, 'invalid_input');
  const clean = value.trim();
  if ((!clean && !optional) || clean.length > max) throw new ApiError(400, 'invalid_input');
  return clean;
}

export function integer(value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw new ApiError(400, 'invalid_input');
  return value;
}

export function requirePhone(value, optional = false) {
  if (optional && !value) return '';
  const phone = phoneNumber(value);
  if (!phone) throw new ApiError(400, 'invalid_phone');
  return phone;
}

const parse = JSON.parse;
const updates = result => (result.meta?.changes || 0) > 0;

function vehicleSummary(vehicle) {
  return {
    id: vehicle.id, name: vehicle.name, type: vehicle.type, plate: vehicle.plate,
    layout: parse(vehicle.layout), fares: parse(vehicle.fares), advance: vehicle.advance,
    color: vehicle.color, ac: Boolean(vehicle.ac), bags: vehicle.bags,
  };
}

function tripSummary(trip) {
  return {
    id: trip.id, vehicleId: trip.vehicle_id, name: trip.name, type: trip.type,
    from: trip.town_from, to: trip.town_to, stops: parse(trip.stops), day: trip.day, pickup: trip.pickup,
    boardingAt: trip.boarding_at, fillRate: trip.fill_rate, advance: trip.advance,
    policy: trip.policy, notes: trip.notes, status: trip.status, updatedAt: trip.updated_at,
    layout: parse(trip.layout), fares: parse(trip.fares), booked: trip.booked, blocked: trip.blocked,
    free: trip.free, termsVersion: trip.terms_version,
  };
}

function bookingSummary(booking) {
  return {
    id: booking.id, code: booking.code, passenger: booking.passenger, phone: booking.phone,
    seats: parse(booking.seats), fare: booking.fare, advance: booking.advance,
    status: booking.status, reason: booking.reason, createdAt: booking.created_at,
  };
}

const tripRows = `SELECT t.*, v.name, v.type, v.plate, v.color, v.ac, v.bags,
  (SELECT COUNT(*) FROM trip_seats WHERE trip_id = t.id AND booking_id IS NOT NULL) AS booked,
  (SELECT COUNT(*) FROM trip_seats WHERE trip_id = t.id AND blocked = 1) AS blocked,
  (SELECT COUNT(*) FROM trip_seats WHERE trip_id = t.id AND blocked = 0 AND booking_id IS NULL) AS free
  FROM trips t JOIN vehicles v ON v.id = t.vehicle_id`;

export async function publicListings(db) {
  const {results} = await db.prepare(`WITH active AS (${tripRows}
    WHERE t.status = 'open' AND t.day >= ? ORDER BY t.day, t.boarding_at, t.id)
    SELECT a.*, d.id AS profile_id, d.name AS driver_name, d.phone, d.whatsapp, d.experience, d.photo_version,
      (SELECT json_group_array(seat) FROM trip_seats WHERE trip_id = a.id AND booking_id IS NOT NULL) AS booked_seats,
      (SELECT json_group_array(seat) FROM trip_seats WHERE trip_id = a.id AND (blocked = 1 OR booking_id IS NOT NULL)) AS occupied
    FROM active a JOIN drivers d ON d.id = a.driver_id AND d.enabled = 1
    ORDER BY a.day, a.boarding_at, a.id LIMIT 100`).bind(indiaDate()).all();
  return results.map(trip => ({
    ...tripSummary(trip), plate: trip.plate, color: trip.color, ac: Boolean(trip.ac), bags: trip.bags,
    occupied: parse(trip.occupied), bookedSeats: parse(trip.booked_seats), driver: {
      name: trip.driver_name, phone: trip.phone, whatsapp: trip.whatsapp, experience: trip.experience,
      photo: trip.photo_version ? `/api/photo/${trip.profile_id}?v=${trip.photo_version}` : null,
    },
  }));
}

export async function workspace(db, session) {
  const [profile, vehicles, trips, files] = await db.batch([
    db.prepare('SELECT name, phone, whatsapp, age, experience, bio, photo_version FROM drivers WHERE id = ?').bind(session.driverId),
    db.prepare('SELECT * FROM vehicles WHERE driver_id = ? ORDER BY name').bind(session.driverId),
    db.prepare(`${tripRows} WHERE t.driver_id = ? ORDER BY CASE WHEN t.day >= ? AND t.status = 'open' THEN 0 ELSE 1 END,
      CASE WHEN t.day >= ? AND t.status = 'open' THEN t.day END, t.day DESC, t.id LIMIT 150`)
      .bind(session.driverId, indiaDate(), indiaDate()),
    db.prepare("SELECT kind FROM driver_files WHERE driver_id = ? AND kind <> 'photo'").bind(session.driverId),
  ]);
  return {profile: profile.results[0], vehicles: vehicles.results.map(vehicleSummary),
    trips: trips.results.map(tripSummary), files: files.results.map(row => row.kind)};
}

async function ownTrip(db, session, id) {
  const trip = await db.prepare(`${tripRows} WHERE t.id = ? AND t.driver_id = ?`).bind(id, session.driverId).first();
  if (!trip) throw new ApiError(404, 'ride_missing');
  return trip;
}

export async function rideDetails(db, session, id) {
  const trip = await ownTrip(db, session, id);
  const [seats, bookings, requests] = await db.batch([
    db.prepare(`SELECT seat, row_num, blocked, booking_id IS NOT NULL AS booked
      FROM trip_seats WHERE trip_id = ?`).bind(id),
    db.prepare('SELECT * FROM bookings WHERE trip_id = ? ORDER BY created_at DESC').bind(id),
    db.prepare(`SELECT r.ref, r.payload FROM ride_requests r
      WHERE r.trip_id = ? AND r.driver_id = ? AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.id = r.receipt)
      ORDER BY r.created_at DESC LIMIT 100`).bind(id,session.driverId),
  ]);
  return {trip: tripSummary(trip), seats: seats.results, bookings: bookings.results.map(bookingSummary),
    requests: requests.results.map(row => ({ref: row.ref, ...parse(row.payload)}))};
}

function fareSettings(input, layout) {
  if (!Array.isArray(input.fares) || input.fares.length !== 3) throw new ApiError(400, 'invalid_input');
  const fares = input.fares.map((fare, row) => layout[row] ? integer(fare, 1, 100000) : 0);
  const advance = integer(input.advance, 0, Math.min(...fares.filter(Boolean)));
  return {fares, advance};
}

export async function saveVehicle(db, session, input, id) {
  const {layout} = input;
  if (!Array.isArray(layout) || layout.length !== 3) throw new ApiError(400, 'invalid_input');
  layout.forEach((count, row) => integer(count, row === 2 ? 0 : 1, 4));
  const name = text(input.name, 60);
  const plate = text(input.plate, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (plate.length < 6 || !['Max', 'SUV', 'Car'].includes(input.type)) throw new ApiError(400, 'invalid_vehicle');
  const color = /^#[\da-f]{6}$/i.test(input.color || '') ? input.color : '#e9edf5';
  const {fares, advance} = fareSettings(input, layout);
  const args = [name, input.type, plate, color, JSON.stringify(layout), Number(input.ac === true),
    integer(input.bags, 0, 3), JSON.stringify(fares), advance];
  try {
    if (id) {
      const hasActiveTrip = await db.prepare(`SELECT 1 FROM trips WHERE vehicle_id = ? AND driver_id = ?
        AND status IN ('open', 'departed') AND day >= ? LIMIT 1`).bind(id, session.driverId, indiaDate()).first();
      const result = await db.prepare(`UPDATE vehicles SET name = ?, type = ?, plate = ?, color = ?, layout = ?,
        ac = ?, bags = ?, fares = ?, advance = ? WHERE id = ? AND driver_id = ? AND ${driverGuard}
        AND (plate = ? OR NOT EXISTS (SELECT 1 FROM trips WHERE vehicle_id = ? AND status IN ('open', 'departed') AND day >= ?))`)
        .bind(...args, id, session.driverId, ...driverGuardArgs(session), plate, id, indiaDate()).run();
      if (!updates(result)) throw new ApiError(hasActiveTrip ? 409 : 404, hasActiveTrip ? 'active_ride' : 'vehicle_missing');
      return id;
    }
    const newId = randomToken(16);
    const result = await db.prepare(`INSERT INTO vehicles (id, driver_id, name, type, plate, color, layout, ac, bags, fares, advance)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${driverGuard}`)
      .bind(newId, session.driverId, ...args, ...driverGuardArgs(session)).run();
    if (!updates(result)) throw new ApiError(401, 'sign_in');
    return newId;
  } catch (error) {
    if (String(error.message).includes('vehicles.plate')) throw new ApiError(409, 'plate_in_use');
    throw error;
  }
}

function tripValues(input, layout) {
  const from = text(input.from, 60);
  const to = text(input.to, 60);
  if (from.toLowerCase() === to.toLowerCase()) throw new ApiError(400, 'invalid_route');
  const day = text(input.day, 10);
  const calendarDate = new Date(`${day}T12:00:00+05:30`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+calendarDate) || indiaDate(+calendarDate) !== day ||
    day < indiaDate() || day > nextDate(180)) throw new ApiError(400, 'invalid_date');
  const boarding = text(input.boardingAt, 5, true);
  if (boarding && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(boarding)) throw new ApiError(400, 'invalid_input');
  const fillRate = input.fillRate ?? null;
  if (fillRate !== null && (!Number.isFinite(fillRate) || fillRate < 0.5 || fillRate > 60)) throw new ApiError(400, 'invalid_input');
  const {fares, advance} = fareSettings(input, layout);
  const policy = text(input.policy, 240, true);
  if (advance && !policy) throw new ApiError(400, 'policy_required');
  return [JSON.stringify(fares), from, to, day, text(input.pickup, 120), boarding || null, fillRate, advance, policy, text(input.notes, 240, true)];
}

export async function saveTrip(db, session, input, id) {
  const prior = id ? await ownTrip(db, session, id) : null;
  const vehicleId = prior?.vehicle_id || text(input.vehicleId, 32);
  const vehicle = await db.prepare('SELECT id, layout FROM vehicles WHERE id = ? AND driver_id = ?').bind(vehicleId, session.driverId).first();
  if (!vehicle) throw new ApiError(404, 'vehicle_missing');
  const layout = parse(prior?.layout || vehicle.layout);
  const args = tripValues(input, layout);
  const [, from, to, day, pickup, boarding] = args;
  const requestedStops = input.stops === undefined && prior ? parse(prior.stops) : input.stops;
  const stops = routeStops(requestedStops, from, to);
  if (!stops) throw new ApiError(400, 'invalid_stops');
  const stopsJson = JSON.stringify(stops);
  const now = Date.now();
  try {
    if (prior) {
      const structuralChange = from !== prior.town_from || to !== prior.town_to || day !== prior.day ||
        pickup !== prior.pickup || boarding !== prior.boarding_at || stopsJson !== prior.stops;
      const result = await db.prepare(`UPDATE trips SET fares = ?, town_from = ?, town_to = ?, day = ?, pickup = ?,
        boarding_at = ?, fill_rate = ?, advance = ?, policy = ?, notes = ?, stops = ?, updated_at = ?, terms_version = terms_version + 1
        WHERE id = ? AND driver_id = ? AND status = 'open' AND terms_version = ? AND ${driverGuard}
        AND (? = 0 OR NOT EXISTS (SELECT 1 FROM bookings WHERE trip_id = ? AND status = 'confirmed'))`)
        .bind(...args, stopsJson, now, id, session.driverId, integer(input.termsVersion, 1, 1e9), ...driverGuardArgs(session), Number(structuralChange), id).run();
      if (!updates(result)) throw new ApiError(409, structuralChange ? 'booking_protects_trip' : 'ride_changed');
      return id;
    }
    const newId = randomToken(16);
    const inserts = [db.prepare(`INSERT INTO trips (id, driver_id, vehicle_id, layout, fares, town_from, town_to, day,
      pickup, boarding_at, fill_rate, advance, policy, notes, stops, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${driverGuard}`)
      .bind(newId, session.driverId, vehicle.id, vehicle.layout, ...args, stopsJson, now, ...driverGuardArgs(session))];
    for (const seat of seatsFor(layout)) {
      inserts.push(db.prepare(`INSERT INTO trip_seats (trip_id, seat, row_num)
        SELECT id, ?, ? FROM trips WHERE id = ?`).bind(seat.id, seat.row, newId));
    }
    const [result] = await db.batch(inserts);
    if (!updates(result)) throw new ApiError(401, 'sign_in');
    return newId;
  } catch (error) {
    if (String(error.message).includes('trips.vehicle_id, trips.day')) throw new ApiError(409, 'active_ride');
    throw error;
  }
}

function requestedSeats(input) {
  const seats = input.seats;
  if (!Array.isArray(seats) || seats.length < 1 || seats.length > 12 || new Set(seats).size !== seats.length ||
    seats.some(seat => typeof seat !== 'string' || !/^[FMR][1-4]$/.test(seat))) throw new ApiError(400, 'invalid_seats');
  return seats;
}

export async function confirmBooking(db, session, tripId, input, id = randomToken()) {
  const trip = await ownTrip(db, session, tripId);
  const seats = requestedSeats(input);
  const passenger = text(input.passenger, 70);
  const phone = requirePhone(input.phone, true);
  const advance = trip.advance * seats.length;
  const fares = parse(trip.fares);
  const fare = seats.reduce((sum, id) => sum + fares['FMR'.indexOf(id[0])], 0);
  if (input.termsVersion !== trip.terms_version || input.fare !== fare || input.advance !== advance) {
    throw new ApiError(409, 'ride_changed');
  }
  if (advance && input.advanceVerified !== true) throw new ApiError(400, 'verify_advance');

  const code = `BM-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`;
  let result;
  try {
    result = await db.prepare(`INSERT INTO bookings (id, code, trip_id, driver_id, passenger, phone, seats, fare, advance, created_at)
      SELECT ?, ?, t.id, t.driver_id, ?, ?, ?, ?, ?, ? FROM trips t
      WHERE t.id = ? AND t.driver_id = ? AND t.status = 'open' AND t.day >= ? AND t.terms_version = ? AND ${driverGuard}`)
      .bind(id, code, passenger, phone, JSON.stringify(seats), fare, advance, Date.now(), tripId, session.driverId,
        indiaDate(), trip.terms_version, ...driverGuardArgs(session)).run();
  } catch (error) {
    if (String(error.message).includes('seat_allocation_conflict')) throw new ApiError(409, 'seat_unavailable');
    throw error;
  }
  if (!updates(result)) throw new ApiError(409, 'ride_changed');
  return {id, code, passenger, phone, seats, fare, advance, status: 'confirmed'};
}

export async function blockSeats(db, session, tripId, input) {
  const seats = requestedSeats(input);
  const json = JSON.stringify(seats);
  const block = Number(input.block === true);
  const stamp = Date.now();
  const results = await db.batch([
    db.prepare(`UPDATE trip_seats SET blocked = ? WHERE trip_id = ? AND booking_id IS NULL AND blocked <> ?
      AND seat IN (SELECT value FROM json_each(?)) AND ${driverGuard}
      AND EXISTS (SELECT 1 FROM trips WHERE id = ? AND driver_id = ? AND status = 'open' AND day >= ?)
      AND (SELECT COUNT(*) FROM trip_seats WHERE trip_id = ? AND booking_id IS NULL AND blocked <> ?
        AND seat IN (SELECT value FROM json_each(?))) = ?`)
      .bind(block, tripId, block, json, ...driverGuardArgs(session), tripId, session.driverId, indiaDate(), tripId, block, json, seats.length),
    db.prepare('UPDATE trips SET updated_at = ? WHERE id = ? AND driver_id = ? AND changes() > 0').bind(stamp, tripId, session.driverId),
  ]);
  if (!updates(results[0])) throw new ApiError(409, 'seat_unavailable');
}

export async function cancelBooking(db, session, id, input) {
  const reason = ['passenger_request', 'driver_cancelled', 'other'].includes(input.reason) ? input.reason : 'driver_cancelled';
  const result = await db.prepare(`UPDATE bookings SET status = 'cancelled', cancelled_at = ?, reason = ?
    WHERE id = ? AND driver_id = ? AND status = 'confirmed' AND ${driverGuard}`)
    .bind(Date.now(), reason, id, session.driverId, ...driverGuardArgs(session)).run();
  if (!updates(result)) throw new ApiError(404, 'booking_missing');
}

export async function changeTripStatus(db, session, id, status) {
  const trip = await ownTrip(db, session, id);
  let condition, args = [];
  if (status === 'cancelled') condition = "status <> 'cancelled'";
  else if (status === 'completed') condition = "status = 'departed'";
  else if (status === 'departed') {
    condition = `status = 'open' AND day = ? AND (boarding_at IS NULL OR boarding_at <= ?)
      AND NOT EXISTS (SELECT 1 FROM trip_seats WHERE trip_id = ? AND booking_id IS NULL AND blocked = 0)`;
    args = [indiaDate(), indiaTime(), id];
  } else throw new ApiError(400, 'invalid_input');
  const result = await db.prepare(`UPDATE trips SET status = ?, updated_at = ? WHERE id = ? AND driver_id = ?
    AND ${condition} AND ${driverGuard}`).bind(status, Date.now(), trip.id, session.driverId, ...args, ...driverGuardArgs(session)).run();
  if (!updates(result)) throw new ApiError(409, status === 'departed' ? 'cannot_depart' : 'ride_changed');
}

export async function publicReceipt(db, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(token)) throw new ApiError(404, 'receipt_missing');
  const row = await db.prepare(`SELECT b.code, b.seats, b.fare, b.advance, b.status, b.reason, t.status AS trip_status,
    t.town_from, t.town_to, t.stops, t.day, t.pickup, t.boarding_at, v.name, v.plate, d.name AS driver_name,
    CASE WHEN d.enabled = 1 THEN d.phone END AS phone, CASE WHEN d.enabled = 1 THEN d.whatsapp END AS whatsapp
    FROM bookings b JOIN trips t ON t.id = b.trip_id JOIN vehicles v ON v.id = t.vehicle_id
    JOIN drivers d ON d.id = b.driver_id WHERE b.id = ?`).bind(token).first();
  if (!row) throw new ApiError(404, 'receipt_missing');
  return {code: row.code, seats: parse(row.seats), fare: row.fare, advance: row.advance, status: row.status,
    reason: row.reason, tripStatus: row.trip_status, from: row.town_from, to: row.town_to, stops: parse(row.stops), day: row.day,
    pickup: row.pickup, boardingAt: row.boarding_at, vehicle: row.name, plate: row.plate,
    driver: {name: row.driver_name, phone: row.phone, whatsapp: row.whatsapp}};
}
