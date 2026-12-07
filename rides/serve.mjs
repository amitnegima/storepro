import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {initializeLocalOperator, readLocalOperatorHash} from './scripts/local-operator.mjs';
import {readFile, stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createWorker} from './worker/index.js';
import {localDatabase} from './scripts/local-db.mjs';
import {prepareLocalStorage} from './scripts/local-storage.mjs';
import {assetHeaders} from './worker/assets.js';
import {loadSheetListings, resolveSheetFeed} from './sheets/master-feed.mjs';
import {passengerListings} from './sheets/passenger-listings.mjs';
import {publicListings} from './worker/rides.js';

import {flushTracking} from './worker/requests.js';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const directory = await prepareLocalStorage();
const port = Number(process.env.BOOKMAX_PORT || 4173);
const configuredHash = process.env.BOOKMAX_OPERATOR_KEY_HASH;
const sheetFeed = process.env.BOOKMAX_SHEETS_URL || '';
if (sheetFeed && !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(sheetFeed)) throw new Error('BOOKMAX_SHEETS_URL must be an Apps Script deployment URL.');
const localKey = configuredHash ? null : await initializeLocalOperator(directory);
const privateSetting = async name => {
  try { return (await readFile(path.join(directory,name),'utf8')).trim(); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
};
const trackingUrl = process.env.BOOKMAX_TRACKING_URL || await privateSetting('tracking-url.txt');
const trackingKey = process.env.BOOKMAX_TRACKING_KEY || await privateSetting('tracking-key.txt');
const env = {DB: await localDatabase(path.join(directory, 'bookmax.sqlite')), BOOKMAX_LOCAL_DEV: '1',
  BOOKMAX_PREVIEW: '1', resolveRideSheet: () => resolveSheetFeed({override:sheetFeed}),
  BOOKMAX_TRACKING_URL: trackingUrl, BOOKMAX_TRACKING_KEY: trackingKey};

let syncing = false;
if (trackingUrl && trackingKey) setInterval(async () => {
  if (syncing) return;
  syncing = true;
  try { await flushTracking(env); }
  catch { console.warn('Booking tracking sync will retry.'); }
  finally { syncing = false; }
}, 30000).unref();

const worker = createWorker(async request => {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405});
  let relative = new URL(request.url).pathname;
  if (relative === '/') relative = '/index.html';
  if (relative === '/rides' || relative === '/rides/') relative = '/rides/index.html';
  if (relative === '/rides/driver' || relative === '/rides/driver/') relative = '/rides/driver/index.html';
  const filename = path.resolve(root, relative.slice(1));
  if (!filename.startsWith(path.resolve(root) + path.sep)) return new Response('Not found', {status: 404});
  try {
    if (!(await stat(filename)).isFile()) return new Response('Not found', {status: 404});
    const headers = assetHeaders(relative);
    if (!relative.startsWith('/rides/')) { delete headers['Content-Security-Policy']; delete headers['Permissions-Policy']; }
    return new Response(request.method === 'HEAD' ? null : await readFile(filename), {headers});
  } catch { return new Response('Not found', {status: 404}); }
});

const server = createServer(async (incoming, outgoing) => {
  try {
    const host = incoming.headers.host;
    const boundPort = server.address().port;
    if (![ `localhost:${boundPort}`, `127.0.0.1:${boundPort}` ].includes(host)) {
      outgoing.writeHead(400).end('Invalid host');
      return;
    }
    const url = new URL(incoming.url, `http://${host}`);
    if (url.host !== host) { outgoing.writeHead(400).end('Invalid URL'); return; }
    const hasBody = !['GET', 'HEAD'].includes(incoming.method);
    const request = new Request(url, {method: incoming.method, headers: incoming.headers,
      ...(hasBody ? {body: Readable.toWeb(incoming), duplex: 'half'} : {})});
    const isApi = url.pathname.startsWith('/rides/api/');
    const origin = incoming.headers.origin;
    const liveOrigin = 'http://' + url.hostname + ':5500';
    const ownOrigin = url.origin;
    if (isApi && origin && origin !== ownOrigin && origin !== liveOrigin) { outgoing.writeHead(403).end(); return; }
    const cors = isApi && origin === liveOrigin ? {
      'Access-Control-Allow-Origin': liveOrigin, 'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin'
    } : {};
    if (incoming.method === 'OPTIONS' && origin === liveOrigin && isApi) { outgoing.writeHead(204, cors).end(); return; }
    // Keep the existing same-origin write validation inside the worker.
    let workerRequest = request;
    if (origin === liveOrigin && isApi) {
      const headers = new Headers(request.headers);
      headers.set('origin', ownOrigin);
      workerRequest = new Request(request, {headers});
    }
    let response;
    if (url.pathname === '/rides/api/listings' && incoming.method === 'GET') {
      try {
        const payload = await passengerListings(() => publicListings(env.DB), () => loadSheetListings({override: sheetFeed}));
        for (const ride of payload.rides) {
          if (!ride.sheetListing && ride.driver.phone === '9000000009' && ride.driver.name === 'BookMax Demo Driver') ride.localDemo = true;
        }
        response = Response.json(payload, {headers: {'Cache-Control':'no-store'}});
      } catch { response = Response.json({error:'service_unavailable'}, {status:503, headers:{'Cache-Control':'no-store'}}); }
    } else if (isApi) {
      const operatorHash = configuredHash || await readLocalOperatorHash(directory);
      response = await worker.fetch(workerRequest, {...env, BOOKMAX_OPERATOR_KEY_HASH: operatorHash});
    } else response = await worker.fetch(workerRequest, env);
    outgoing.writeHead(response.status, {...Object.fromEntries(response.headers), ...cors});
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch { outgoing.writeHead(500).end('Local preview error'); }
});
server.listen(port, '127.0.0.1', () => {
  console.log(`StorePro preview at http://127.0.0.1:${server.address().port} (rides at /rides/)`);
  if (localKey) console.log(`Local operator key: ${localKey}`);
  if (!configuredHash) console.log('To issue a replacement local operator key, run npm run rides:operator-key.');
});
