'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../scripts/library-apps-script.js'), 'utf8');
const tokenVersion = source.match(/var SCRIPT_VERSION = (\d+);/)[1];

function fixture() {
  let now = '2026-11-30T18:29:00Z';
  let locked = false;
  let rowCapacity = 1;
  let created = 0;
  let formats = 0;
  const records = [];
  const properties = new Map([['DASHBOARD_TOKEN', 'fixture-staff'], ['TOKEN_SCRIPT_VERSION', tokenVersion]]);
  const members = [
    ['MemberID', 'StartDate', 'ExpiryDate', 'Status'],
    ['001', '2026-11-01', '2026-12-02', 'Active'],
    ['EXPIRED', '2026-11-01', '2026-11-29', 'Active'],
    ['FUTURE', '2026-12-02', '2026-12-30', 'Active'],
    ['PENDING', '2026-11-01', '2026-12-02', 'Pending']
  ];
  const attendance = {
    setName(name) { assert.equal(name, 'Attendance'); },
    setFrozenRows(count) { assert.equal(count, 1); },
    getParent: () => privateBook,
    getLastRow: () => records.length,
    getMaxRows: () => rowCapacity,
    insertRowsAfter(row, count) { assert.equal(row, rowCapacity); rowCapacity += count; },
    getRange(row, col, height = 1, width = 1) {
      return {
        getValues: () => records.slice(row - 1, row - 1 + height).map(r => r.slice(col - 1, col - 1 + width)),
        setValues(values) { assert.ok(locked); records[row - 1] = Array.from(values[0]); return this; },
        setFontWeight() { return this; },
        setNumberFormat() { return this; }
      };
    }
  };
  const privateBook = {
    getId: () => 'private-attendance',
    getUrl: () => 'https://example.test/private-attendance',
    getSheets: () => [attendance],
    setSpreadsheetTimeZone(tz) { assert.equal(tz, 'Asia/Kolkata'); },
    getSheetByName: name => name === 'Attendance' ? attendance : null
  };
  function FixtureDate(...args) { return args.length ? new Date(...args) : new Date(now); }
  FixtureDate.prototype = Date.prototype;
  FixtureDate.parse = Date.parse;
  const context = vm.createContext({
    Date: FixtureDate,
    console: { error() {} },
    Logger: { log() {} },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: text => ({ text, setMimeType() { return this; } })
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => properties.get(key),
      setProperty: (key, value) => properties.set(key, value),
      deleteProperty: key => properties.delete(key)
    }) },
    LockService: { getScriptLock: () => ({
      tryLock() { assert.equal(locked, false); locked = true; return true; },
      releaseLock() { locked = false; }
    }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getId: () => 'public-library',
        getName: () => 'Fictional Library',
        getSheetByName(name) {
          assert.equal(name, 'Members');
          return { getDataRange: () => ({ getValues: () => members }) };
        }
      }),
      create(name) { assert.equal(name, 'Attendance - Fictional Library'); created++; return privateBook; },
      openById(id) { assert.equal(id, privateBook.getId()); return privateBook; },
      flush() { assert.ok(locked); }
    },
    Utilities: {
      formatDate(date, zone, pattern) {
        assert.equal(zone, 'Asia/Kolkata');
        formats++;
        const iso = new Date(date.getTime() + 330 * 60000).toISOString();
        return pattern === 'yyyy-MM-dd' ? iso.slice(0, 10) : iso.slice(11, 19);
      }
    }
  });
  vm.runInContext(source, context);
  function post(action, memberId, token = 'fixture-staff', date) {
    return JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ action, memberId, token, date }) } }).text);
  }
  return { context, post, properties, records, created: () => created, formats: () => formats, setTime: value => { now = value; } };
}

test('attendance requires an authenticated POST and a separate private spreadsheet', () => {
  const library = fixture();
  assert.equal(library.post('checkInMember', '001').error, 'attendance_not_configured');
  library.context.setupAttendance();
  library.context.setupAttendance();
  assert.equal(library.created(), 1);
  assert.equal(library.properties.get('ATTENDANCE_SPREADSHEET_ID'), 'private-attendance');
  for (const action of ['checkInMember', 'getAttendance']) {
    const query = library.context.doGet({ parameter: { action, memberId: '001', token: 'fixture-staff' } });
    assert.equal(JSON.parse(query.text).error, 'forbidden');
    assert.equal(library.post(action, '001', 'wrong-token').error, 'forbidden');
  }
  library.properties.set('ATTENDANCE_SPREADSHEET_ID', 'public-library');
  assert.match(library.post('getAttendance').error, /check its setup/i);
  library.properties.delete('DASHBOARD_TOKEN');
  assert.equal(library.post('checkInMember', '001').error, 'forbidden');
  assert.equal(library.records.length, 1);
});

test('records one check-in per active member per Kolkata day, including retries', () => {
  const library = fixture();
  library.context.setupAttendance();
  assert.deepEqual(library.post('checkInMember', '001'), {
    ok: true, alreadyRecorded: false, date: '2026-11-30', time: '23:59:00'
  });
  library.setTime('2026-11-30T18:29:45Z');
  assert.deepEqual(library.post('checkInMember', '001'), {
    ok: true, alreadyRecorded: true, date: '2026-11-30', time: '23:59:00'
  });
  assert.deepEqual(library.post('getAttendance').entries, [{ memberId: '001', time: '23:59:00' }]);
  assert.match(library.post('checkInMember', '=1+1').error, /invalid/i);
  assert.match(library.post('checkInMember', 'ABSENT').error, /not found/i);
  assert.match(library.post('checkInMember', 'EXPIRED').error, /expired/i);
  assert.match(library.post('checkInMember', 'FUTURE').error, /not started/i);
  assert.match(library.post('checkInMember', 'PENDING').error, /active/i);
  assert.equal(library.records.length, 2);
  library.setTime('2026-11-30T18:30:00Z');
  assert.deepEqual(library.post('getAttendance'), { ok: true, date: '2026-12-01', entries: [] });
  assert.deepEqual(library.post('checkInMember', '001'), {
    ok: true, alreadyRecorded: false, date: '2026-12-01', time: '00:00:00'
  });
  assert.equal(library.records.length, 3);
});

test('attendance history returns check-ins for the selected day and rejects invalid dates', () => {
  const library = fixture();
  library.context.setupAttendance();
  library.post('checkInMember', '001');
  library.setTime('2026-12-01T02:29:00Z');
  library.post('checkInMember', '001');
  assert.deepEqual(library.post('getAttendance', undefined, 'fixture-staff', '2026-11-30'), {
    ok: true, date: '2026-11-30', entries: [{ memberId: '001', time: '23:59:00' }]
  });
  assert.deepEqual(library.post('getAttendance', undefined, 'fixture-staff', '2026-11-29'), {
    ok: true, date: '2026-11-29', entries: []
  });
  for (const invalid of ['2026-02-30', '2026-12-02', '30 Nov 2026']) {
    assert.match(library.post('getAttendance', undefined, 'fixture-staff', invalid).error, /valid attendance date/i);
  }
});

test('attendance history formats timestamps only for matching rows', () => {
  const library = fixture();
  library.context.setupAttendance();
  for (let i = 0; i < 2000; i++) library.records.push([new Date('2026-10-30T07:00:00Z'), 'OLD-' + i]);
  library.records.push([new Date('2026-11-30T06:00:00Z'), '001']);
  assert.deepEqual(library.post('getAttendance', undefined, 'fixture-staff', '2026-11-30').entries, [
    { memberId: '001', time: '11:30:00' }
  ]);
  assert.equal(library.formats(), 2, 'formats today and the matching time only');
});
