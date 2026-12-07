import assert from 'node:assert/strict';
import {test} from 'node:test';
import {passengerListings} from '../sheets/passenger-listings.mjs';

test('driver trip updates appear alongside sheet rides in date order', async () => {
  const edited = {id: 'driver-trip', day: '2099-04-08', pickup: 'New stop', booked: 3, free: 1};
  const sheetOnly = {id: 'sheet-trip', day: '2099-04-07'};
  const feed = async () => ({rides: [{...edited, pickup: 'Old stop', free: 4}, sheetOnly]});
  const result = await passengerListings(async () => [edited], feed);
  assert.deepEqual(result.rides, [sheetOnly, edited]);
  assert.equal(result.sheetUnavailable, false);
});

test('a sheet outage preserves published driver rides and signals an incomplete list', async () => {
  const unavailable = async () => { throw new Error('unavailable'); };
  const ride = {id: 'driver-trip', day: '2099-01-01'};
  const result = await passengerListings(async () => [ride], unavailable);
  assert.equal(result.sheetUnavailable, true);
  assert.deepEqual(result.rides, [ride]);
  await assert.rejects(passengerListings(async () => [], unavailable), /listing_unavailable/);
});
