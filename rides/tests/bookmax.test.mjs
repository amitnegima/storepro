import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {localDatabase} from '../scripts/local-db.mjs';
import worker from '../worker/index.js';
import {digest, randomToken} from '../worker/security.js';
import {indiaDate, nextDate} from '../public/js/domain.js';

const origin = 'https://bookmax.test';
const operatorKey = randomToken();
let env, operator, driver, other, vehicle, published;

async function request(path, {cookie, method = 'GET', body, requestOrigin = origin, headers: extra = {}} = {}) {
  const headers = new Headers({origin: requestOrigin, ...extra});
  if (cookie) headers.set('cookie', cookie);
  if (body && !(body instanceof Uint8Array)) { headers.set('Content-Type', 'application/json'); body = JSON.stringify(body); }
  const response = await worker.fetch(new Request(`${origin}/api/${path}`, {method, headers, body}), env);
  const isJson = response.headers.get('content-type')?.includes('application/json');
  return {status: response.status, headers: response.headers,
    data: isJson ? await response.json() : new Uint8Array(await response.arrayBuffer())};
}
const post = (path, body, cookie) => request(path, {method: 'POST', body, cookie});
const put = (path, body, cookie) => request(path, {method: 'PUT', body, cookie});
const cookie = result => result.headers.get('Set-Cookie').split(';')[0];

async function createDriver(name, phone) {
  const result = await post('operator/drivers', {name, phone, contactConsent: true}, operator);
  assert.equal(result.status, 201);
  const account = result.data;
  const loggedIn = await post('auth/login', {mode: 'driver', phone, key: account.key});
  assert.equal(loggedIn.status, 200);
  return {...account, session: cookie(loggedIn)};
}

const vehicleInput = {name: 'Sample Max', type: 'Max', plate: 'UK 00 TEST 01', color: '#778899', layout: [2, 3, 4],
  bags: 1, ac: false, fares: [350, 300, 250], advance: 100};
const draftRide = () => ({vehicleId: vehicle, from: 'Town A', to: 'Town B', stops: [' Sample Junction ', 'Sample Market'], day: indiaDate(), pickup: 'Main stop',
  fares: [350, 300, 250], advance: 100, fillRate: 8, policy: 'Call driver for the agreed refund.'});
const booking = (seats, extra = {}) => ({passenger: 'Example passenger', phone: '9000000003', seats, termsVersion: 1,
  fare: seats.reduce((total, seat) => total + [350, 300, 250]['FMR'.indexOf(seat[0])], 0),
  advance: seats.length * 100, advanceVerified: true, ...extra});

before(async () => {
  env = {DB: await localDatabase(), BOOKMAX_OPERATOR_KEY_HASH: await digest(operatorKey)};
  const signedIn = await post('auth/login', {mode: 'operator', key: operatorKey});
  assert.equal(signedIn.status, 200);
  assert.match(signedIn.headers.get('Set-Cookie'), /^__Host-bookmax-session=.*HttpOnly; SameSite=Strict; Secure/);
  operator = cookie(signedIn);
  driver = await createDriver('Driver A', '9000000001');
  other = await createDriver('Driver B', '9000000002');
  const setup = await post('driver/vehicles', vehicleInput, driver.session);
  assert.equal(setup.status, 201);
  vehicle = setup.data.id;
  const ride = await post('driver/rides', draftRide(), driver.session);
  assert.equal(ride.status, 201);
  published = ride.data.id;
});
after(() => env.DB.close());

test('passenger request is idempotent, scoped to its driver, and allocates seats once after token verification',async()=>{
  const id=(await post('driver/rides',{...draftRide(),day:nextDate(6)},driver.session)).data.id;
  const ref=crypto.randomUUID();
  const details={ref,ride:id,seats:['F1'],name:'Test passenger',pickup:'Gate',note:'',fare:350,token:100,version:1};
  assert.equal((await post('requests',details)).status,201);
  assert.equal((await post('requests',details)).status,201);
  assert.equal((await post('requests',{...details,name:'Other passenger'})).status,409);
  const route='driver/requests/'+ref;
  assert.equal((await request(route)).status,401);
  assert.equal((await request(route,{cookie:other.session})).status,404);
  assert.equal((await post(route,{verified:true},other.session)).status,404);
  assert.equal((await request(route,{cookie:driver.session})).data.status,'requested');
  const pending = (await request('driver/rides/'+id,{cookie:driver.session})).data;
  assert.equal(pending.trip.booked,0);
  assert.equal(pending.requests[0].ref,ref);
  assert.equal((await post(route,{},driver.session)).status,400);
  const confirmed=await post(route,{verified:true},driver.session);
  assert.equal(confirmed.data.status,'confirmed');
  assert.equal((await post(route,{verified:true},driver.session)).data.code,confirmed.data.code);
  const updated = (await request('driver/rides/'+id,{cookie:driver.session})).data;
  assert.equal(updated.trip.booked,1);
  assert.deepEqual(updated.requests,[]);
  await post('driver/rides/'+id+'/status',{status:'cancelled'},driver.session);
});

test('public lists published seats across sessions without private driver or passenger records', async () => {
  const view = await request('listings');
  assert.equal(view.status, 200);
  assert.ok(view.headers.get('cache-control').includes('no-store'));
  const [ride] = view.data.rides;
  assert.equal(ride.driver.phone, driver.phone);
  assert.equal(ride.free, 9);
  assert.equal(ride.booked, 0);
  assert.equal(ride.blocked, 0);
  assert.deepEqual(ride.stops, ['Sample Junction', 'Sample Market']);
  assert.deepEqual(ride.occupied, []);
  assert.ok(!JSON.stringify(view.data).includes('key_hash'));
});

test('rejects invalid or repeated stop names when posting a ride', async () => {
  for (const stops of [['Sample Junction', 'sample junction'], ['town b'], ['x'.repeat(61)], Array.from({length: 7}, (_, i) => `Stop ${i}`), null]) {
    const result = await post('driver/rides', {...draftRide(), stops}, driver.session);
    assert.equal(result.status, 400);
    assert.equal(result.data.error, 'invalid_stops');
  }
});

test('passengers and operators cannot confirm, and other drivers cannot access the ride', async () => {
  assert.equal((await post(`driver/rides/${published}/confirm`, booking(['R1']))).status, 401);
  assert.equal((await post(`driver/rides/${published}/confirm`, booking(['R1']), operator)).status, 403);
  assert.equal((await post(`driver/rides/${published}/confirm`, booking(['R1']), other.session)).status, 404);
  assert.equal((await request(`driver/rides/${published}`, {cookie: other.session})).status, 404);
  assert.equal((await post('operator/drivers', {name: 'Unauthorized'}, driver.session)).status, 403);
  assert.equal((await request(`driver/rides/${published}/confirm`, {cookie: driver.session, method: 'POST',
    body: booking(['R1']), requestOrigin: 'https://different-origin.test'})).status, 403);
});

test('driver keys match the registered phone and protect each owner’s vehicles, trips and account controls', async () => {
  const mixedCredentials = await post('auth/login', {mode: 'driver', phone: other.phone, key: driver.key});
  assert.equal(mixedCredentials.status, 401);
  assert.equal(mixedCredentials.headers.get('Set-Cookie'), null);

  const otherVehicle = await post('driver/vehicles', {...vehicleInput, name: 'Second driver car', plate: 'UK 00 TEST 02'}, other.session);
  assert.equal(otherVehicle.status, 201);
  const mine = await request('driver/workspace', {cookie: driver.session});
  const theirs = await request('driver/workspace', {cookie: other.session});
  assert.deepEqual(mine.data.vehicles.map(item => item.id), [vehicle]);
  assert.deepEqual(theirs.data.vehicles.map(item => item.id), [otherVehicle.data.id]);
  assert.deepEqual(theirs.data.trips, []);
  assert.equal((await put(`driver/vehicles/${vehicle}`, {...vehicleInput, name: 'Changed vehicle'}, other.session)).status, 404);
  assert.equal((await post('driver/rides', draftRide(), other.session)).status, 404);
  assert.equal((await put(`driver/rides/${published}`, {...draftRide(), termsVersion: 1}, other.session)).status, 404);
  assert.equal((await post(`driver/rides/${published}/seats`, {seats: ['F1'], block: true}, other.session)).status, 409);
  assert.equal((await post(`driver/rides/${published}/status`, {status: 'cancelled'}, other.session)).status, 404);
  assert.equal((await post(`operator/drivers/${driver.id}/key`, undefined, other.session)).status, 403);
  assert.equal((await post(`operator/drivers/${driver.id}/disable`, undefined, other.session)).status, 403);

  const after = await request('driver/workspace', {cookie: driver.session});
  assert.deepEqual(after.data, mine.data);
  const directory = await request('operator/drivers', {cookie: operator});
  assert.equal(directory.status, 200);
  for (const response of [mine, theirs, directory]) {
    const serialized = JSON.stringify(response.data);
    assert.ok(!serialized.includes(driver.key) && !serialized.includes(other.key));
    assert.ok(!serialized.includes('key_hash'));
  }
});

test('a multi-seat booking rolls back completely when even one seat is unavailable', async () => {
  const results = await Promise.all([post(`driver/rides/${published}/confirm`, booking(['R1']), driver.session),
    post(`driver/rides/${published}/confirm`, booking(['R1']), driver.session)]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  const failed = await post(`driver/rides/${published}/confirm`, booking(['R1', 'R2']), driver.session);
  assert.equal(failed.data.error, 'seat_unavailable');
  const view = await request(`driver/rides/${published}`, {cookie: driver.session});
  assert.equal(view.data.bookings.length, 1);
  assert.equal(view.data.seats.find(seat => seat.seat === 'R2').booked, 0);
  assert.equal((await request('listings')).data.rides[0].free, 8);
});

test('walk-in blocks and unblocks multiple seats without touching confirmed ones', async () => {
  const invalid = await post(`driver/rides/${published}/seats`, {seats: ['R1', 'R2'], block: true}, driver.session);
  assert.equal(invalid.status, 409);
  const block = await post(`driver/rides/${published}/seats`, {seats: ['R2', 'R3'], block: true}, driver.session);
  assert.equal(block.status, 200);
  const summaries = [
    (await request('listings')).data.rides[0],
    (await request('driver/workspace', {cookie: driver.session})).data.trips[0],
    (await request(`driver/rides/${published}`, {cookie: driver.session})).data.trip,
  ];
  for (const trip of summaries) {
    assert.equal(trip.booked, 1);
    assert.equal(trip.blocked, 2);
    assert.equal(trip.free, 6);
  }
  assert.equal((await post(`driver/rides/${published}/confirm`, booking(['R2']), driver.session)).status, 409);
  assert.equal((await post(`driver/rides/${published}/seats`, {seats: ['R2', 'R3'], block: false}, driver.session)).status, 200);
  assert.equal((await request('listings')).data.rides[0].free, 8);
});

test('requires external advance verification, protects paid bookings and rejects a stale fare', async () => {
  const noAdvance = await post(`driver/rides/${published}/confirm`, booking(['R2'], {advanceVerified: false}), driver.session);
  assert.equal(noAdvance.data.error, 'verify_advance');
  const routeChange = await put(`driver/rides/${published}`, {...draftRide(), to: 'Different town', termsVersion: 1}, driver.session);
  assert.equal(routeChange.data.error, 'booking_protects_trip');
  const stopChange = await put(`driver/rides/${published}`, {...draftRide(), stops: ['Sample Market', 'Sample Junction'], termsVersion: 1}, driver.session);
  assert.equal(stopChange.data.error, 'booking_protects_trip');
  const noTerms = await put(`driver/rides/${published}`, {...draftRide(), policy: '', termsVersion: 1}, driver.session);
  assert.equal(noTerms.data.error, 'policy_required');
  const fareChange = await put(`driver/rides/${published}`, {...draftRide(), stops: undefined, fares: [350, 300, 225], termsVersion: 1}, driver.session);
  assert.equal(fareChange.status, 200);
  assert.equal((await post(`driver/rides/${published}/confirm`, booking(['R2']), driver.session)).data.error, 'ride_changed');
  const fresh = await post(`driver/rides/${published}/confirm`, booking(['R2'], {termsVersion: 2, fare: 225}), driver.session);
  assert.equal(fresh.status, 201);
  const view = await request(`driver/rides/${published}`, {cookie: driver.session});
  assert.deepEqual(view.data.trip.stops, ['Sample Junction', 'Sample Market']);
  assert.equal(view.data.bookings.find(entry => entry.seats.includes('R1')).fare, 250);
});

test('booking status omits passenger data and reflects cancellations from the driver', async () => {
  const view = await request(`driver/rides/${published}`, {cookie: driver.session});
  const [ticket] = view.data.bookings;
  const receipt = await post('receipt', {token: ticket.id});
  assert.equal(receipt.status, 200);
  assert.equal(receipt.data.code, ticket.code);
  assert.equal(receipt.data.status, 'confirmed');
  assert.deepEqual(receipt.data.stops, ['Sample Junction', 'Sample Market']);
  assert.ok(!JSON.stringify(receipt.data).includes(ticket.passenger));
  assert.ok(!JSON.stringify(receipt.data).includes(ticket.phone));
  assert.equal((await post('receipt', {token: ticket.code})).status, 404);
  assert.equal((await post(`driver/bookings/${ticket.id}/cancel`, {}, other.session)).status, 404);
  assert.equal((await post(`driver/bookings/${ticket.id}/cancel`, {}, driver.session)).status, 200);
  assert.equal((await post('receipt', {token: ticket.id})).data.status, 'cancelled');
  const after = (await request('listings')).data.rides[0];
  assert.equal(after.free, 8);
  assert.equal((await post(`driver/rides/${published}/status`, {status: 'cancelled'}, driver.session)).status, 200);
  assert.deepEqual((await request('listings')).data.rides, []);
  const cancelled = await request(`driver/rides/${published}`, {cookie: driver.session});
  assert.ok(cancelled.data.bookings.every(entry => entry.status === 'cancelled'));
});

test('private attachments are only served from the owning account and signed URLs are unnecessary', async () => {
  const bytes = new TextEncoder().encode('%PDF-1.7\nExample driver document for testing.');
  const upload = await request('driver/files/licence', {method: 'PUT', cookie: driver.session, body: bytes,
    headers: {'Content-Type': 'application/pdf'}});
  assert.equal(upload.status, 200);
  assert.equal((await request('driver/files/licence')).status, 401);
  assert.equal((await request('driver/files/licence', {cookie: other.session})).status, 404);
  assert.equal((await request('driver/files/licence', {cookie: operator})).status, 403);
  const download = await request('driver/files/licence', {cookie: driver.session});
  assert.equal(download.status, 200);
  assert.deepEqual(download.data, bytes);
  assert.match(download.headers.get('content-disposition'), /^attachment/);
});

test('key rotation revokes prior sessions, and disabling revokes the current key', async () => {
  const newKey = await post(`operator/drivers/${other.id}/key`, undefined, operator);
  assert.equal(newKey.status, 200);
  assert.equal((await request('driver/workspace', {cookie: other.session})).status, 401);
  assert.equal((await post('auth/login', {phone: other.phone, key: other.key})).status, 401);
  const updated = await post('auth/login', {phone: other.phone, key: newKey.data.key});
  assert.equal(updated.status, 200);
  await post(`operator/drivers/${other.id}/disable`, undefined, operator);
  await post(`operator/drivers/${other.id}/enable`, undefined, operator);
  assert.equal((await request('driver/workspace', {cookie: cookie(updated)})).status, 401);
  assert.equal((await post('auth/login', {phone: other.phone, key: newKey.data.key})).status, 401);
});

test('expired or full-state transitions are enforced by the server', async () => {
  const ride = await post('driver/rides', {...draftRide(), day: nextDate()}, driver.session);
  assert.equal(ride.status, 201);
  assert.equal((await post(`driver/rides/${ride.data.id}/status`, {status: 'departed'}, driver.session)).data.error, 'cannot_depart');
  const today = await post('driver/rides', draftRide(), driver.session);
  assert.equal(today.status, 201);
  const id = today.data.id;
  const seats = ['F1', 'F2', 'M1', 'M2', 'M3', 'R1', 'R2', 'R3', 'R4'];
  assert.equal((await post(`driver/rides/${id}/seats`, {seats, block: true}, driver.session)).status, 200);
  assert.equal((await post(`driver/rides/${id}/status`, {status: 'departed'}, driver.session)).status, 200);
  assert.equal((await post(`driver/rides/${id}/status`, {status: 'completed'}, driver.session)).status, 200);
  assert.equal((await post(`driver/rides/${id}/confirm`, booking(['F1']), driver.session)).status, 409);
});

test('portable public worker does not accept Sites owner login', async () => {
  const anonymous = await post('auth/login', {mode: 'site'});
  assert.equal(anonymous.status, 401);
  assert.equal((await request('session')).data.siteOwner, false);
});

test('StorePro ride API prefix reaches the same service and enforces same-origin writes', async () => {
  const listed = await worker.fetch(new Request(origin + '/rides/api/listings'), env);
  assert.equal(listed.status, 200);
  assert.ok(Array.isArray((await listed.json()).rides));
  const rejected = await worker.fetch(new Request(origin + '/rides/api/auth/logout', {method: 'POST', headers: {origin: 'https://other.test'}}), env);
  assert.equal(rejected.status, 403);
});
