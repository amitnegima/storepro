'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('../../vendor/sheetjs-0.20.3.mini.js');
const { build } = require('../../assets/site/library/library-workbook.js');

const options = () => ({
  configRows: [
    ['Key', 'Value'], ['ShopName', 'Example Study Library'], ['SeatPrefix', 'LIB'],
    ['SeatCapacity', '40'], ['ShiftCount', '2'], ['EnableFullDay', 'yes'], ['Phone', '0012345678']
  ],
  productRows: [
    ['name', 'category', 'price', 'unit', 'description', 'stock', 'duration', 'shift'],
    ['Monthly Shift', 'Plans', 600, '30 days', '', 'available', '30 days', 'S1|S2'],
    ['Monthly Full Day', 'Plans', 1000, '30 days', '', 'available', '30 days', 'FULL']
  ],
  now: new Date(2026, 10, 12, 12)
});

const rows = (workbook, name) => XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '' });
const roundTrip = workbook => XLSX.read(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });

test('exports a real XLSX with backend-compatible headers and empty live records', () => {
  const workbook = roundTrip(build(options()));
  assert.deepEqual(workbook.SheetNames, ['Start Here', 'Config', 'Products', 'Members', 'Members_Archive', 'Demo Members']);
  const backend = fs.readFileSync(path.join(__dirname, '../../scripts/library-apps-script.js'), 'utf8');
  const headers = [...backend.match(/var MEMBERS_HEADERS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
  const archiveExtra = [...backend.match(/var ARCHIVE_EXTRA = \[([^\]]+)\];/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
  assert.equal(headers.length, 24);
  assert.deepEqual(rows(workbook, 'Members'), [headers]);
  assert.deepEqual(rows(workbook, 'Members_Archive'), [headers.concat(archiveExtra)]);
  assert.deepEqual(rows(workbook, 'Config'), options().configRows);
  assert.deepEqual(rows(workbook, 'Products'), options().productRows);
  assert.equal(workbook.Sheets.Members['!autofilter'].ref, 'A1:X1');
});

test('fictional samples use the chosen prefix, plans, shifts, amounts and local dates', () => {
  const workbook = roundTrip(build(options()));
  const samples = XLSX.utils.sheet_to_json(workbook.Sheets['Demo Members'], { defval: '' });
  assert.equal(samples.length, 2);
  assert.equal(samples[0].Seat, 'LIB1');
  assert.equal(samples[0].Shift, 'S1');
  assert.equal(samples[0].Plan, 'Monthly Shift');
  assert.equal(samples[0].TotalPaid, 600);
  assert.equal(samples[0].StartDate, '2026-11-12');
  assert.equal(samples[0].ExpiryDate, '2026-12-12');
  assert.equal(samples[1].Seat, 'LIB2');
  assert.equal(samples[1].Shift, 'FULL');
  assert.equal(samples[1].Plan, 'Monthly Full Day');
  assert.equal(samples[1].Status, 'Pending');
  assert.equal(samples[1].TotalPaid, 0);
  for (const sample of samples) {
    assert.match(sample.Notes, /FICTIONAL SAMPLE/);
    assert.equal(sample.Phone, '');
    assert.equal(sample.Aadhar, '');
    assert.equal(sample.Email, '');
  }
});

test('sample data is optional and never inserted into either live member tab', () => {
  const workbook = roundTrip(build({ ...options(), includeSamples: false }));
  assert.equal(workbook.SheetNames.includes('Demo Members'), false);
  assert.equal(rows(workbook, 'Members').length, 1);
  assert.equal(rows(workbook, 'Members_Archive').length, 1);
  assert.match(rows(workbook, 'Start Here').find(([name]) => name === 'Demo Members')[1], /Not included/);
});

test('single-seat examples avoid two current bookings for the same seat', () => {
  const input = options();
  input.configRows.find(([name]) => name === 'SeatCapacity')[1] = '1';
  const samples = XLSX.utils.sheet_to_json(build(input).Sheets['Demo Members'], { defval: '' });
  assert.equal(samples[1].Seat, 'LIB1');
  assert.equal(samples[1].Status, 'Expired');
  assert.equal(samples[1].ExpiryDate, '2026-11-11');
  assert.equal(samples[0].Status, 'Active');
});

test('formula-like values, leading zeros and Unicode remain literal text after XLSX roundtrip', () => {
  const input = options();
  input.configRows[1][1] = '=HYPERLINK("https://invalid.example", "किताब")';
  input.configRows.push(['Address', '+123 Main Road'], ['Notes', '@test']);
  input.productRows[1][0] = '=1+1';
  const workbook = roundTrip(build(input));
  assert.equal(workbook.Sheets.Config.B2.t, 's');
  assert.equal(workbook.Sheets.Config.B2.v, input.configRows[1][1]);
  assert.equal(workbook.Sheets.Config.B7.v, '0012345678');
  for (const sheet of Object.values(workbook.Sheets)) {
    for (const [address, cell] of Object.entries(sheet)) {
      if (!address.startsWith('!')) assert.equal(cell.f, undefined, `${address} must not become an Excel formula`);
    }
  }
  assert.equal(workbook.Sheets.Products.A2.t, 's');
  assert.equal(workbook.Sheets.Products.A2.v, '=1+1');
});

test('invalid tables, invalid dates and empty sample plans fail with a usable message', () => {
  assert.throws(() => build(), /Config must include/);
  assert.throws(() => build({ ...options(), now: 'bad date' }), /valid date/);
  const input = options();
  input.productRows = [input.productRows[0]];
  assert.throws(() => build(input), /at least one membership plan/);
});
