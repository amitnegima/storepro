const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');

test('build versions the worker from published content deterministically', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'storepro-cache-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ['scripts', 'pages/site', 'public-files', 'assets', 'rides/public']) fs.mkdirSync(path.join(dir, name), { recursive: true });
  fs.copyFileSync(path.join(root, 'scripts/build-site.mjs'), path.join(dir, 'scripts/build-site.mjs'));
  fs.copyFileSync(path.join(root, 'sw.js'), path.join(dir, 'sw.js'));
  fs.writeFileSync(path.join(dir, 'pages/site/index.html'), 'page');
  const asset = path.join(dir, 'assets/app.js');
  fs.writeFileSync(asset, 'first');
  const build = () => {
    execFileSync(process.execPath, [path.join(dir, 'scripts/build-site.mjs')]);
    return fs.readFileSync(path.join(dir, 'dist/sw.js'), 'utf8').match(/^var CACHE_NAME = '([^']+)'/)[1];
  };
  const first = build();
  assert.match(first, /^storepro-[a-f0-9]{20}$/);
  assert.equal(build(), first);
  fs.writeFileSync(asset, 'changed');
  assert.notEqual(build(), first);
});

test('worker clears only old StorePro caches and revalidates assets with offline fallback', async () => {
  const listeners = {};
  const deleted = [];
  const stored = [];
  const cache = { put: async (request, response) => stored.push([request, response]) };
  const caches = {
    keys: async () => ['storepro-old', 'another-app', 'storepro-v148'],
    delete: async name => deleted.push(name),
    open: async () => cache,
    match: async () => 'offline copy'
  };
  let offline = false;
  const self = { location: { origin: 'https://example.com' }, addEventListener: (type, cb) => { listeners[type] = cb; }, clients: { claim: async () => {}, matchAll: async () => [] } };
  const response = { status: 200, clone: () => 'new copy' };
  let options;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), { self, caches, URL, fetch: async (request, opts) => { options = opts; if (offline) throw Error('offline'); return response; } });
  let activation;
  listeners.activate({ waitUntil: promise => { activation = promise; } });
  await activation;
  assert.deepEqual(deleted, ['storepro-old']);
  const request = { method: 'GET', url: 'https://example.com/assets/app.js', mode: 'same-origin' };
  let apiIntercepted = false;
  listeners.fetch({ request: { method: 'GET', url: 'https://example.com/rides/api/driver/workspace' }, respondWith: () => { apiIntercepted = true; } });
  assert.equal(apiIntercepted, false);
  let result;
  listeners.fetch({ request, respondWith: promise => { result = promise; } });
  assert.equal(await result, response);
  assert.equal(options.cache, 'no-cache');
  assert.equal(stored[0][1], 'new copy');
  offline = true;
  listeners.fetch({ request, respondWith: promise => { result = promise; } });
  assert.equal(await result, 'offline copy');
});
