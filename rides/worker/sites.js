import {createWorker} from './index.js';
import {assetHeaders, assetPath} from './assets.js';
import embedded from 'bookmax:assets';

export default createWorker((request) => {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405});
  const path = assetPath(new URL(request.url).pathname);
  if (!Object.hasOwn(embedded, path)) return new Response('Not found', {status: 404});
  const asset = embedded[path];
  const headers = {...assetHeaders(path), ETag: asset.etag};
  if (asset.etag === request.headers.get('if-none-match')) return new Response(null, {status: 304, headers});
  const body = request.method === 'HEAD' ? null : asset.binary ? Uint8Array.from(atob(asset.data), c => c.charCodeAt(0)) : asset.data;
  return new Response(body, {headers});
}, {allowSiteOwner: true});
