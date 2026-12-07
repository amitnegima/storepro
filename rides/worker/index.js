import {phoneNumber} from '../public/js/domain.js';
import {ApiError, assertSameOrigin, jsonBody, readSession, signIn, signOut, siteOwnerAvailable} from './security.js';
import {blockSeats, cancelBooking, changeTripStatus, confirmBooking, publicListings, publicReceipt, rideDetails, saveTrip, saveVehicle, workspace} from './rides.js';
import {driverFile, issueDriverKey, operatorDrivers, removeFile, setDriverAccess, updateProfile, uploadFile} from './drivers.js';

import {newRequest, driverRequest, flushTracking} from './requests.js';
import {loadSheetListings} from '../sheets/master-feed.mjs';
import {passengerListings} from '../sheets/passenger-listings.mjs';

const idPattern = /^[A-Za-z0-9_-]{22}$/;
const tokenPattern = /^[A-Za-z0-9_-]{32}$/;

function json(data, status = 200, headers = {}) {
  return Response.json(data, {status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers}});
}

function requireRole(session, role) {
  if (!session) throw new ApiError(401, 'sign_in');
  if (session.role !== role) throw new ApiError(403, 'forbidden');
}

async function api(request, env, path, allowSiteOwner) {
  const {DB: db} = env;
  if (!db) throw new ApiError(503, 'service_unavailable');
  const [area, feature, action, extra] = path;
  const verb = request.method;
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(verb)) throw new ApiError(405, 'method');
  const origin = request.headers.get('origin');
  const proxyOrigin = env.BOOKMAX_STOREFRONT_ORIGINS?.split(',').includes(origin);
  if (verb !== 'GET' && !proxyOrigin) assertSameOrigin(request);

  if (area === 'listings' && !feature && verb === 'GET') {
    if (env.BOOKMAX_SHEETS_URL) {
      return json(await passengerListings(() => publicListings(db), () => loadSheetListings({override:env.BOOKMAX_SHEETS_URL})));
    }
    return json({rides: await publicListings(db), support: phoneNumber(env.BOOKMAX_SUPPORT_PHONE) || '9717732597',
      examples: env.BOOKMAX_PREVIEW === '1'});
  }
  if (area === 'requests' && !feature && verb === 'POST') return json(await newRequest(env,await jsonBody(request)),201);
  if (area === 'receipt' && !feature && verb === 'POST') {
    const {token} = await jsonBody(request);
    return json(await publicReceipt(db, token));
  }
  if (area === 'photo' && idPattern.test(feature) && !action && verb === 'GET') {
    return driverFile(db, 'photo', feature, true);
  }

  const session = await readSession(db, request, env, allowSiteOwner);
  if (area === 'session' && !feature && verb === 'GET') {
    return json({session: session ? {role: session.role, name: session.name} : null,
      siteOwner: siteOwnerAvailable(request, env, allowSiteOwner)});
  }
  if (area === 'auth' && !action && feature === 'login' && verb === 'POST') {
    const {session: user, cookie} = await signIn(db, request, env, await jsonBody(request), allowSiteOwner);
    return json({session: user}, 200, {'Set-Cookie': cookie});
  }
  if (area === 'auth' && !action && feature === 'logout' && verb === 'POST') {
    return json({ok: true}, 200, {'Set-Cookie': await signOut(db, request, env, session)});
  }

  if (area === 'operator') {
    requireRole(session, 'operator');
    if (feature === 'drivers' && !action) {
      if (verb === 'GET') return json({drivers: await operatorDrivers(db)});
      if (verb === 'POST') return json(await issueDriverKey(db, await jsonBody(request)), 201);
    }
    if (feature === 'drivers' && idPattern.test(action) && verb === 'POST') {
      if (extra === 'key') return json(await issueDriverKey(db, {}, action));
      if (extra === 'enable' || extra === 'disable') {
        await setDriverAccess(db, action, extra === 'enable');
        return json({ok: true});
      }
    }
  }
  if (area === 'driver') {
    requireRole(session, 'driver');
    if (feature === 'requests' && action && !extra && ['GET','POST'].includes(verb)) {
      return json(await driverRequest(env,session,action,verb === 'POST' ? await jsonBody(request) : null));
    }
    if (feature === 'workspace' && !action && verb === 'GET') return json(await workspace(db, session));
    if (feature === 'profile' && !action && verb === 'PUT') {
      await updateProfile(db, session, await jsonBody(request));
      return json({ok: true});
    }
    if (feature === 'files' && action && !extra) {
      if (verb === 'GET') return driverFile(db, action, session.driverId);
      if (verb === 'PUT') await uploadFile(db, request, session, action);
      else if (verb === 'DELETE') await removeFile(db, session, action);
      else throw new ApiError(405, 'method');
      return json({ok: true});
    }
    if (feature === 'vehicles' && ((!action && verb === 'POST') || (idPattern.test(action) && !extra && verb === 'PUT'))) {
      return json({id: await saveVehicle(db, session, await jsonBody(request), action)}, action ? 200 : 201);
    }
    if (feature === 'rides' && !action && verb === 'POST') {
      return json({id: await saveTrip(db, session, await jsonBody(request))}, 201);
    }
    if (feature === 'rides' && idPattern.test(action)) {
      if (!extra && verb === 'GET') return json(await rideDetails(db, session, action));
      if (!extra && verb === 'PUT') return json({id: await saveTrip(db, session, await jsonBody(request), action)});
      if (extra === 'confirm' && verb === 'POST') return json(await confirmBooking(db, session, action, await jsonBody(request)), 201);
      if (extra === 'seats' && verb === 'POST') {
        await blockSeats(db, session, action, await jsonBody(request));
        return json({ok: true});
      }
      if (extra === 'status' && verb === 'POST') {
        const {status} = await jsonBody(request);
        await changeTripStatus(db, session, action, status);
        return json({ok: true});
      }
    }
    if (feature === 'bookings' && tokenPattern.test(action) && extra === 'cancel' && verb === 'POST') {
      await cancelBooking(db, session, action, await jsonBody(request));
      return json({ok: true});
    }
  }
  throw new ApiError(404, 'not_found');
}

export function createWorker(serveAsset, {allowSiteOwner = false} = {}) {
  return {
    async fetch(request, env) {
      const path = new URL(request.url).pathname;
      const apiPath = path.startsWith('/rides/api/') ? path.slice('/rides'.length) : path;
      if (!apiPath.startsWith('/api/')) return serveAsset(request, env);
      try {
        const parts = apiPath.slice(5).split('/');
        if (parts.length > 4) throw new ApiError(404, 'not_found');
        return await api(request, env, parts, allowSiteOwner);
      } catch (error) {
        if (error instanceof ApiError) return json({error: error.message}, error.status);
        console.error(`BookMax API failed (${request.method} /api/${path.split('/')[2]}): ${error.name}`);
        return json({error: 'service_unavailable'}, 503);
      }
    },
  };
}

export default {
  ...createWorker((request, env) => env.ASSETS.fetch(request)),
  scheduled(_event, env, context) {
    context.waitUntil(flushTracking(env));
  },
};
