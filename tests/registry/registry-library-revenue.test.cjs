'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../../scripts/registry-apps-script.js'), 'utf8');
const headers = ['Status', 'StartDate', 'TotalPaid', 'Discount'];
const members = [headers,
  ['Active', '2026-11-26', 600, 25],
  ['Pending', '2026-12-25', '800', 0],
  ['Active', '2026-11-25', 900, 0],
  ['Deleted', '2026-11-27', 10000, 0]
];
const history = [
  ['CycleStart', 'CycleEnd', 'Revenue', 'Discount'],
  ['2026-05-26', '2026-06-25', 2600, 0],
  ['2026-06-26', '2026-07-25', 49000.1, 1600],
  ['2026-10-26', '2026-11-25', 47300.01, 1299.99],
  ['2026-10-26', '2026-11-25', 47300.01, 1299.99],
  ['2026-11-26', '2026-12-25', 9999, 0]
];

function createRegistry(stores = [], tenants = {}) {
  const opened = [];
  const sheet = rows => ({ getDataRange: () => ({ getValues: () => rows }) });
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : ['2026-11-29T12:00:00Z'])); }
  }
  const registry = vm.createContext({
    Date: FixedDate,
    Utilities: { formatDate(value) { return new Date(value).toISOString().slice(0, 10); } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'fictional-admin-token' }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: name => name === 'Stores' ? sheet(stores) : null }),
      openById(id) {
        opened.push(id);
        if (!tenants[id]) throw new Error('No access');
        return { getSheetByName: name => tenants[id][name] ? sheet(tenants[id][name]) : null };
      }
    }
  });
  vm.runInContext(source, registry);
  return { registry, opened };
}

test('library totals follow current membership cycle and saved received amounts', () => {
  const { registry } = createRegistry();
  const result = registry.calculateAdminLibraryRevenue_(members, history, 'study-point', '2026-11-29');
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    current: { start: '2026-11-26', end: '2026-12-25', received: 1400, discount: 25, members: 2, complete: true },
    history: { available: true, complete: true, received: 96300.11, cycles: 2, lastCycleReceived: 47300.01 }
  });
  const other = registry.calculateAdminLibraryRevenue_(members, history, 'another-library', '2026-11-29');
  assert.equal(other.history.received, 98900.11, 'only Study Point excludes its mock cycle');
});

test('year boundaries, incomplete current records, and incomplete history are explicit', () => {
  const { registry } = createRegistry();
  const year = registry.calculateAdminLibraryRevenue_([headers], null, 'other', '2027-01-01');
  assert.equal(year.current.start, '2026-12-26');
  assert.equal(year.current.end, '2027-01-25');
  assert.equal(year.history.available, false);
  const invalid = registry.calculateAdminLibraryRevenue_([headers, ['Active', 'bad date', 600, 0], ['Active', '2026-11-27', 'unknown', 0]], history, 'study-point', '2026-11-29');
  assert.equal(invalid.current.complete, false);
  const duplicate = history.concat([['2026-10-26', '2026-11-25', 123, 0]]);
  assert.equal(registry.calculateAdminLibraryRevenue_(members, duplicate, 'study-point', '2026-11-29').history.complete, false);
  const overlap = history.concat([['2026-11-01', '2026-11-20', 123, 0]]);
  assert.equal(registry.calculateAdminLibraryRevenue_(members, overlap, 'study-point', '2026-11-29').history.complete, false);
  assert.equal(registry.calculateAdminLibraryRevenue_([['Status', 'StartDate']], null, 'other', '2026-11-29').error, 'members_schema');
});

test('authenticated endpoint returns aggregate values only and reports inaccessible or duplicate sheets', () => {
  const stores = [
    ['Slug', 'ShopType', 'SheetID'],
    ['study-point', 'LibraryV2', 'fictional-library'],
    ['missing-library', 'LibraryV2', 'unavailable'],
    ['duplicate-one', 'LibraryV2', 'duplicate'],
    ['duplicate-two', 'LibraryV2', 'duplicate'],
    ['retail', 'Grocery', 'retail-sheet']
  ];
  const { registry, opened } = createRegistry(stores, { 'fictional-library': { Members: members, Revenue_History: history } });
  const get = token => JSON.parse(registry.doGet({ parameter: { action: 'adminLibraryRevenue', token } }).text);
  assert.equal(get('').error, 'forbidden');
  assert.deepEqual(opened, []);
  const result = get('fictional-admin-token');
  assert.equal(result.ok, true);
  assert.equal(result.libraries.find(row => row.slug === 'study-point').summary.current.received, 1400);
  assert.equal(result.libraries.find(row => row.slug === 'missing-library').reason, 'sheet_unavailable');
  assert.equal(result.libraries.find(row => row.slug === 'duplicate-one').reason, 'duplicate_registry');
  assert.deepEqual(opened, ['fictional-library', 'unavailable']);
  assert.equal(JSON.stringify(result).includes('fictional-library'), false, 'sheet IDs and member rows are not returned');
});

test('single-store retail recalculation does not write to other rows or duplicated slugs', () => {
  const { registry } = createRegistry();
  const headings = ['Slug', 'SheetID', 'LastOrderAt', 'TotalOrders', 'TotalRevenue', 'Rating', 'ReviewCount'];
  let rows = [headings, ['one', 'sheet-one'], ['two', 'sheet-two']];
  const written = [];
  const storeSheet = {
    getLastColumn: () => headings.length,
    getDataRange: () => ({ getValues: () => rows }),
    getRange(row, col) {
      if (row === 1) return { getValues: () => [headings] };
      return { setValue: value => written.push({ row, col, value }) };
    }
  };
  const opened = [];
  registry.SpreadsheetApp = {
    getActiveSpreadsheet: () => ({ getSheetByName: () => storeSheet }),
    openById(id) {
      opened.push(id);
      return { getSheetByName: () => ({ getDataRange: () => ({ getValues: () => [
        ['id', 'date&time', 'total', 'status'], ['order-1', '2026-11-29', 600, 'completed']
      ] }) }) };
    }
  };
  const get = (slug, token = 'fictional-admin-token') => JSON.parse(registry.doGet({ parameter: { action: 'recalcHealthForStore', slug, token } }).text);
  assert.equal(get('one', '').error, 'forbidden');
  assert.equal(get('one').updated, 1);
  assert.deepEqual(opened, ['sheet-one']);
  assert.ok(written.length > 0 && written.every(entry => entry.row === 2));
  written.length = 0;
  rows = [headings, ['one', 'sheet-one'], ['one', 'sheet-two']];
  assert.equal(get('one').error, 'duplicate_registry');
  assert.deepEqual(written, []);
});
