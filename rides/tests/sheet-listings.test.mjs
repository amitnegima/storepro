import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('sheet feed publishes only valid, consented public rides and excludes private columns', async t => {
 const source=await readFile(new URL('../sheets/ride-listings.gs', import.meta.url),'utf8');
 let rows;
 const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'test'})},SpreadsheetApp:{openById:()=>({getSheetByName:name=>name==="PublicRides"?({getDataRange:()=>({getValues:()=>rows})}):null})}, Utilities:{formatDate:()=> '2026-01-01'}, Date, Set, JSON, Number, String, Math};
 vm.createContext(ctx); vm.runInContext(source,ctx);
 const keys=[...ctx.RIDE_HEADERS,'PassengerPhone','Secret'];
 const input={RideID:'ride1',Status:'open',Public:'yes',DriverConsent:'yes',Vehicle:'Test Car',VehicleType:'Car',From:'Town A',To:'Town B',TravelDate:'2099-01-01',Pickup:'Station',FrontSeats:1,MiddleSeats:2,BackSeats:0,FrontFare:150,MiddleFare:100,BackFare:0,OccupiedSeats:'M1',Advance:0,RefundTerms:'',DriverName:'Example Driver',DriverPhone:'9000000001',DriverWhatsApp:'9000000001',Bags:1,AirConditioning:'no',PassengerPhone:'private',Secret:'secret'};
 const values=o=>keys.map(k=>o[k]??'');
 rows=[keys,values(input),values({...input,RideID:'private',Public:'no'}),values({...input,RideID:'noconsent',DriverConsent:'no'}),values({...input,RideID:'badseat',OccupiedSeats:'R3'}),values({...input,RideID:'huge',FrontSeats:999999999})];
 const data=ctx.readRideListings_();
 assert.equal(data.rides.length,1); assert.equal(data.rides[0].free,2); assert.equal(data.rides[0].driver.phone,'9000000001');
 assert.equal(data.rides[0].stops.length,0);
 assert.equal(Object.hasOwn(data.rides[0], 'booked'), false);
 assert.equal(JSON.stringify(data).includes('private'),false); assert.equal(JSON.stringify(data).includes('secret'),false);
 rows=[[...keys,'ViaStops'], [...values(input),'Sample Junction | Sample Market\nSample Square'],
   [...values({...input,RideID:'duplicate-stop'}),'Sample Junction | sample junction'],
   [...values({...input,RideID:'arrives-early'}),'Town B | Sample Market']];
 const published=ctx.readRideListings_().rides;
 assert.equal(published.length,1);
 assert.deepEqual(Array.from(published[0].stops),['Sample Junction','Sample Market','Sample Square']);

 await t.test('separates operator-confirmed seats while preserving legacy occupied counts', () => {
   const seatRow = (id, booked) => [...values({...input, RideID:id, OccupiedSeats:'F1,M1'}), booked];
   rows = [[...keys, 'BookedSeats'], seatRow('mixed', ' m1 '), seatRow('all', 'F1, m1'),
     seatRow('zero', 'None'), seatRow('unknown', ''), seatRow('conflict', 'M2'),
     seatRow('duplicate', 'M1, m1'), seatRow('invalid', 'none,M1'), seatRow('broken', 'M1,')];
   const listed = Array.from(ctx.readRideListings_().rides);
   assert.deepEqual(listed.map(ride => ride.id), ['mixed', 'all', 'zero', 'unknown']);
   assert.deepEqual(listed.map(ride => [ride.booked, ride.blocked, ride.free]),
     [[1, 1, 1], [2, 0, 1], [0, 2, 1], [undefined, undefined, 1]]);
   assert.equal(listed.every(ride => ride.occupied.length === 2), true);
 });
});
