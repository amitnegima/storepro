import {ApiError, randomToken} from './security.js';
import {confirmBooking, publicListings, text} from './rides.js';
const refPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/;
export async function sheetRequest(env,input) {
  const url = env.resolveRideSheet ? await env.resolveRideSheet() : env.BOOKMAX_SHEETS_URL;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) throw new ApiError(503,'tracking_unavailable');
  if (env.BOOKMAX_TRACKING_URL && url !== env.BOOKMAX_TRACKING_URL) throw new ApiError(503,'tracking_unavailable');
  const response = await fetch(url,{method:'POST',body:JSON.stringify(input),signal:AbortSignal.timeout(20000)});
  const result = await response.json().catch(()=>null);
  if (result?.error) throw new ApiError(409, result.error);
  if (!response.ok || !result || result.ref !== input.ref || typeof result.sample !== 'boolean') throw new ApiError(503,'tracking_unavailable');
  return {...result,driverUrl:url+'?confirm='+encodeURIComponent(result.ref)};
}

export async function newRequest(env,input) {
  if (!refPattern.test(input.ref)) throw new ApiError(400,'invalid_input');
  if (input.sheet === true) return sheetRequest(env,input);
  const db = env.DB;
  const ride = (await publicListings(db)).find(r=>r.id===input.ride);
  if (!ride) throw new ApiError(404,'ride_missing');
  const seats = input.seats;
  if (!Array.isArray(seats) || !seats.length || seats.length>12 || new Set(seats).size!==seats.length ||
    seats.some(s=>typeof s!=='string' || !/^[FMR][1-4]$/.test(s) || +s[1]>ride.layout['FMR'.indexOf(s[0])])) throw new ApiError(400,'invalid_seats');
  const fare = seats.reduce((sum,s)=>sum+ride.fares['FMR'.indexOf(s[0])],0);
  if (input.version!==ride.termsVersion || fare!==input.fare || input.token!==ride.advance*seats.length) throw new ApiError(409,'ride_changed');
  const payload=JSON.stringify({passenger:text(input.name,70),pickup:text(input.pickup,120,true),note:text(input.note,240,true),
    seats,fare,advance:input.token,termsVersion:ride.termsVersion});
  const prior=await db.prepare('SELECT payload,trip_id FROM ride_requests WHERE ref=?').bind(input.ref).first();
  if (prior && (prior.payload!==payload || prior.trip_id!==ride.id)) throw new ApiError(409,'ride_changed');
  if (!prior) {
    if (seats.some(s=>ride.occupied.includes(s))) throw new ApiError(409,'seat_unavailable');
    await db.prepare(`INSERT OR IGNORE INTO ride_requests (ref,trip_id,driver_id,payload,created_at,receipt) SELECT ?,id,driver_id,?,?,? FROM trips WHERE id=? AND status='open' AND terms_version=?
      AND (SELECT count(*) FROM ride_requests WHERE trip_id=? AND created_at>?)<120`)
      .bind(input.ref,payload,Date.now(),randomToken(),ride.id,ride.termsVersion,ride.id,Date.now()-3600000).run();
    const saved=await db.prepare('SELECT payload,trip_id FROM ride_requests WHERE ref=?').bind(input.ref).first();
    if (saved?.payload!==payload || saved.trip_id!==ride.id) throw new ApiError(409,'ride_changed');
  }
  await syncNative(env,input.ref);
  return {ref:input.ref};
}

export async function driverRequest(env,session,ref,submit) {
  if (!refPattern.test(ref)) throw new ApiError(404,'ride_missing');
  const db=env.DB;
  const row=await db.prepare('SELECT * FROM ride_requests WHERE ref=? AND driver_id=?').bind(ref,session.driverId).first();
  if (!row) throw new ApiError(404,'ride_missing');
  const payload=JSON.parse(row.payload);
  const readBooking=()=>db.prepare('SELECT code,status FROM bookings WHERE id=? AND driver_id=?').bind(row.receipt,session.driverId).first();
  let result=await readBooking();
  if (!result && submit) {
    try { result=await confirmBooking(db,session,row.trip_id,{...payload,advanceVerified:submit.verified===true},row.receipt); }
    catch(err) { result=await readBooking(); if (!result) throw err; }
  }
  if (result) await syncNative(env,ref);
  return {trip:row.trip_id,...payload,status:result?.status || 'requested',code:result?.code};
}

// Mirror private server records only to the operator-configured, authenticated tracking destination.
async function syncNative(env,ref) {
  if (!env.BOOKMAX_TRACKING_URL && !env.BOOKMAX_TRACKING_KEY) return;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.BOOKMAX_TRACKING_URL) || !(env.BOOKMAX_TRACKING_KEY?.length>=32)) throw new ApiError(503,'tracking_unavailable');
  const row=await env.DB.prepare(`SELECT r.trip_id,r.payload,r.tracked_status,b.status FROM ride_requests r LEFT JOIN bookings b ON b.id=r.receipt WHERE r.ref=?`).bind(ref).first();
  const status = row.status || 'requested';
  if (status === row.tracked_status) return;
  const data=JSON.stringify({ref,ride:row.trip_id,...JSON.parse(row.payload),status:row.status || 'requested',time:Date.now()});
  const bytes=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',bytes.encode(env.BOOKMAX_TRACKING_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes.encode(data))),b=>b.toString(16).padStart(2,'0')).join('');
  const reply=await fetch(env.BOOKMAX_TRACKING_URL,{method:'POST',body:JSON.stringify({data,sig}),signal:AbortSignal.timeout(20000)});
  if ((await reply.json().catch(()=>null))?.ref!==ref) throw new ApiError(503,'tracking_unavailable');
  await env.DB.prepare('UPDATE ride_requests SET tracked_status=? WHERE ref=? AND tracked_status IS ?').bind(status,ref,row.tracked_status).run();
}

export async function flushTracking(env) {
  if (!env.BOOKMAX_TRACKING_URL || !env.BOOKMAX_TRACKING_KEY) return;
  const {results}=await env.DB.prepare(`SELECT r.ref FROM ride_requests r LEFT JOIN bookings b ON b.id=r.receipt
    WHERE r.tracked_status IS NOT COALESCE(b.status,'requested') ORDER BY r.created_at LIMIT 10`).all();
  for (const row of results) await syncNative(env,row.ref);
}
