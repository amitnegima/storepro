const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function registryFixture() {
  const scripts = [];
  const sandbox = {
    document: {
      createElement: () => ({ remove() {} }),
      head: { append: script => scripts.push(script) }
    },
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of ['entity-config.js', 'public-registry.js']) {
    const source = fs.readFileSync(path.join(__dirname, '../../assets/site/directory', file), 'utf8');
    vm.runInContext(source, sandbox, { filename: file });
  }
  const respond = (columns, rows) => {
    const callback = new URL(scripts.at(-1).src).searchParams.get('tqx').split('responseHandler:')[1];
    sandbox[callback]({
      table: { cols: columns.map(label => ({ label })), rows: rows.map(row => ({ c: row.map(v => ({ v })) })) }
    });
  };
  return { ...sandbox.StoreProPublicRegistry, respond, scripts };
}

test('public profiles preserve each original destination and respect registry visibility and data availability', async () => {
  const { load, respond } = registryFixture();
  const pending = load();
  respond(['Slug', 'ShopType', 'Active', 'Public', 'URL', 'Rating', 'ReviewCount', 'Pickup'], [
    ['fixture-grocery', 'Grocery', '', '', 'https://shop.example/products', 4.6, 8, 'yes'],
    ['fixture-pharmacy', 'Pharmacy', '', '', '', 6, -1, ''],
    ['fixture-inactive', 'Grocery', 'inactive'],
    ['fixture-private', 'Grocery', '', 'false']
  ]);
  const listings = JSON.parse(JSON.stringify(await pending));
  assert.deepEqual(listings.map(({ slug }) => slug), ['fixture-grocery', 'fixture-pharmacy']);
  assert.equal(listings[0].url, 'home.html?store=fixture-grocery&view=business');
  assert.equal(listings[0].actionUrl, 'https://shop.example/products');
  assert.deepEqual(listings[0].fulfillment, ['pickup']);
  assert.equal(listings[0].rating, 4.6);
  assert.equal(listings[0].reviewCount, 8);
  assert.equal(listings[1].actionUrl, 'index.html?store=fixture-pharmacy');
  assert.deepEqual(listings[1].fulfillment, []);
  assert.equal(listings[1].rating, 0);
  assert.equal(listings[1].reviewCount, 0);
});

test('a registry request shares in-flight results and can recover after a failed load', async () => {
  const { load, respond, scripts } = registryFixture();
  const pending = load();
  assert.equal(load(), pending);
  scripts[0].onerror();
  await assert.rejects(pending, /registry is unavailable/);
  const retry = load();
  assert.equal(scripts.length, 2);
  respond(['Slug'], [['fixture-shop']]);
  assert.equal((await retry)[0].slug, 'fixture-shop');
});

test('a configured business uses the registry slug when matched by an alias', async () => {
  const { load, respond } = registryFixture();
  const pending = load();
  respond(['Slug', 'Subdomain'], [['fixture-library', 'study-point']]);
  const listing = (await pending)[0];
  assert.equal(listing.configSlug, 'study-point-library');
  assert.equal(listing.url, 'home.html?store=fixture-library');
});

test('Meat registry types and related aliases map to the meat shop category', async () => {
  const { load, respond } = registryFixture();
  const pending = load();
  respond(['Slug', 'ShopType'], [
    ['fixture-meat', 'Meat'], ['fixture-meat-shop', 'Meat Shop'], ['fixture-fish', 'Fish Shop'],
    ['fixture-poultry', 'Poultry'], ['fixture-restaurant', 'Restaurant']
  ]);
  const types = Array.from(await pending, listing => listing.type);
  assert.deepEqual(types, ['meatshop', 'meatshop', 'meatshop', 'meatshop', 'restaurant']);
});

test('shop details request only public Config fields and preserve published review data', async () => {
  const { loadDetails, respond, scripts } = registryFixture();
  assert.equal(await loadDetails({ sheetId: '../invalid' }), null);
  const pending = loadDetails({ sheetId: 'fictional-sheet', rating: 4.2, reviewCount: 17 });
  const request = new URL(scripts[0].src);
  assert.equal(request.searchParams.get('sheet'), 'Config');
  assert.match(request.searchParams.get('tq'), /select A, B where lower\(A\) matches/);
  assert.doesNotMatch(request.searchParams.get('tq'), /order|member|password/i);
  respond(['Key', 'Value'], [
    ['Rating', '4.8'], ['RatingCount', '42'], ['Review1Name', 'Example Visitor'],
    ['Review1Text', 'A helpful team.'], ['Review1Stars', '5'],
    ['Review2Name', 'Another Visitor'], ['Review2Text', 'A quiet spot.'], ['Review2Stars', '9'],
    ['Review3Name', 'Incomplete Review'], ['HoursMon', '10:00–17:00'], ['DashboardPin', 'fictional']
  ]);
  const result = JSON.parse(JSON.stringify(await pending));
  assert.equal(result.rating, 4.8);
  assert.equal(result.reviewCount, 42);
  assert.deepEqual(result.hours, [['Mon', '10:00–17:00']]);
  assert.deepEqual(result.reviews.map(review => review.stars), [5, 0]);
  assert.equal(result.reviews[0].text, 'A helpful team.');
  assert.equal(Object.hasOwn(result, 'dashboardpin'), false);
});


test('service providers use explicitly public contact fields and a details page', async () => {
  const { load, respond } = registryFixture();
  const pending = load();
  respond(['Slug', 'ShopType', 'ShopName', 'City', 'ServiceArea', 'PublicPhone', 'PublicWhatsApp', 'OwnerPhone', 'Public'], [
    ['fixture-electrician', 'Service Provider', 'Example Electrical', 'Example City', 'North district', '9999999999', '919999999999', '8888888888', 'yes'],
    ['fixture-private-service', 'Service', 'Private', '', '', '', '', '', 'no']
  ]);
  const listings = await pending;
  assert.equal(listings.length, 1);
  assert.equal(listings[0].type, 'service');
  assert.equal(listings[0].url, 'home.html?store=fixture-electrician&view=details');
  assert.equal(listings[0].publicPhone, '9999999999');
  assert.equal(listings[0].publicWhatsapp, '919999999999');
  assert.equal(listings[0].serviceArea, 'North district');
  assert.equal(JSON.stringify(listings[0]).includes('8888888888'), false);
});

test('community feature requires public visibility and recorded consent', async () => {
  const { load, respond } = registryFixture();
  const pending = load();
  respond(['Slug', 'ShopType', 'Public', 'CommunityFeatured', 'PublicConsent', 'PublicPhoto'], [
    ['fixture-person', 'Community Person', 'yes', 'yes', 'yes', 'https://example.org/person.jpg'],
    ['fixture-unconsented', 'Service Provider', 'yes', 'yes', '', 'https://example.org/private.jpg'],
    ['fixture-unpublished', 'Person', 'no', 'yes', 'yes', ''],
    ['fixture-shop', 'Grocery', 'yes', 'yes', 'yes', '']
  ]);
  const entries = await pending;
  assert.equal(entries.length, 3);
  assert.equal(entries[0].type, 'person');
  assert.equal(entries[0].communityFeatured, true);
  assert.equal(entries[0].publicPhoto, 'https://example.org/person.jpg');
  assert.equal(entries[0].url, 'home.html?store=fixture-person&view=details');
  assert.equal(entries[1].communityFeatured, false);
  assert.equal(entries[1].publicPhoto, '');
  assert.equal(entries[2].communityFeatured, false);
});
