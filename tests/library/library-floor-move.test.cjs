'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../../scripts/library-apps-script.js'), 'utf8');
const headers = ['MemberID', 'Name', 'Seat', 'Shift', 'TotalPaid', 'StartDate', 'Status'];
const floors = '2~Upper floor~5~1~Coming soon|3~Terrace~10~1~Closed';
const defaultMembers = [
  headers,
  ['A', 'Full', 'LIB1', 'FULL', 1200, '2026-11-01', 'Active'],
  ['B', 'Morning', 'LIB2', 'S1', 600, '2026-11-05', 'Active'],
  ['C', 'Evening', 'LIB2', 'S2', 0, '2026-11-06', 'Pending'],
  ['D', 'Reserved seat conflict', 'LIB3', 'S1', 400, '2026-11-07', 'Active'],
  ['E', 'Already upstairs', 'F2_1', 'S2', 900, '2026-11-02', 'Active'],
  ['F', 'Old membership', 'LIB5', 'FULL', 500, '2026-01-01', 'Expired'],
  ['G', 'Unassigned', '', 'S2', 0, '2026-11-08', 'Pending']
];

function fixture(rows = defaultMembers) {
  let sheets = {
    Config: { id: 0, rows: [['Key', 'Value'], ['Slug', 'study-point'], ['Floors', floors], ['BlockedSeats', 'F2_3-S1:Reserved,LIB4:Repair'], ['SeatPrefix', 'LIB']] },
    Members: { id: 1, rows: structuredClone(rows) },
    Members_Archive: { id: 2, rows: [headers.slice(), ['H', 'Historical', 'LIB1', 'FULL', 1300, '2025-11-01', 'Renewed']] },
    Revenue_History: { id: 3, rows: [['Cycle', 'Received'], ['Oct', 25000]] }
  };
  const version = source.match(/var SCRIPT_VERSION = (\d+);/)[1];
  const props = new Map([['DASHBOARD_TOKEN', 'staff'], ['TOKEN_SCRIPT_VERSION', version]]);
  let locked = false;
  let batchCalls = 0;
  const sheetFormulas = new Map();
  function sheet(name) {
    const current = sheets[name];
    if (!current) return null;
    return {
      getSheetId: () => current.id,
      getLastRow: () => current.rows.length,
      getDataRange: () => ({ getValues: () => structuredClone(current.rows) }),
      getRange(row, col, height = 1, width = 1) {
        return {
          getValues: () => current.rows.slice(row - 1, row + height - 1).map(r => r.slice(col - 1, col + width - 1)),
          getFormula: () => sheetFormulas.get(`${name}:${row}:${col}`) || '',
          getFormulas: () => Array.from({ length: height }, (_, index) => [sheetFormulas.get(`${name}:${row + index}:${col}`) || '']),
          setValue: value => { current.rows[row - 1][col - 1] = value; }
        };
      },
      appendRow: row => current.rows.push(Array.from(row))
    };
  }

  const context = vm.createContext({
    console: { error() {} },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: text => ({ text, setMimeType() { return this; } })
    },
    SpreadsheetApp: {
      flush() { assert.ok(locked); },
      getActiveSpreadsheet: () => ({
        getSheetByName: sheet,
        getSheets: () => Object.keys(sheets).map(sheet),
        getId: () => 'fictional-workbook'
      })
    },
    LockService: { getScriptLock: () => ({
      tryLock() { assert.equal(locked, false); locked = true; return true; },
      releaseLock() { locked = false; }
    }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => props.get(key),
      setProperty: (key, value) => props.set(key, value),
      deleteProperty: key => props.delete(key)
    }) },
    Utilities: {
      getUuid: randomUUID,
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (algo, value) => Array.from(createHash(algo).update(value).digest())
    },
    Sheets: { Spreadsheets: { batchUpdate({ requests }, spreadsheetId) {
      assert.ok(locked);
      assert.equal(spreadsheetId, 'fictional-workbook');
      batchCalls++;
      const pending = structuredClone(sheets);
      for (const request of requests) {
        if (request.addSheet) {
          const { title, sheetId } = request.addSheet.properties;
          assert.equal(Boolean(pending[title]), false);
          pending[title] = { id: sheetId, rows: [] };
        } else if (request.appendCells) {
          const { sheetId, rows: addedRows, fields } = request.appendCells;
          assert.equal(fields, 'userEnteredValue');
          const target = Object.values(pending).find(value => value.id === sheetId);
          target.rows.push(...Array.from(addedRows, row => Array.from(row.values, cell => cell.userEnteredValue.stringValue)));
        } else {
          const { start, rows: changedRows, fields } = request.updateCells;
          assert.equal(fields, 'userEnteredValue');
          const target = Object.values(pending).find(value => value.id === start.sheetId);
          target.rows[start.rowIndex][start.columnIndex] = changedRows[0].values[0].userEnteredValue.stringValue;
        }
      }
      if (context.failBatch) throw new Error('Simulated atomic batch rejection');
      sheets = pending;
      if (context.loseBatchResponse) throw new Error('Simulated loss of commit response');
    } } }
  });
  vm.runInContext(source, context);
  const decode = result => result.text[0] === '{' ? JSON.parse(result.text) : result.text;
  const post = (action, data = {}, token = 'staff') => decode(context.doPost({ postData: { contents: JSON.stringify({ action, token, ...data }) } }));
  const get = (action, data = {}) => decode(context.doGet({ parameter: { action, token: 'staff', ...data } }));
  return { context, post, get, props, sheetFormulas, sheets: () => sheets, batchCalls: () => batchCalls };
}

test('previews active and pending moves, commits only seat cells and floor settings, and confirms a retry once', () => {
  const env = fixture();
  const baseline = structuredClone(env.sheets());
  const preview = env.post('previewFloorMove');
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.moves.map(({ memberId, to }) => [memberId, to]), [['A', 'F2_4'], ['B', 'F2_2'], ['C', 'F2_2'], ['D', 'F2_1']]);
  assert.deepEqual(env.sheets(), baseline);

  env.context.loseBatchResponse = true;
  assert.match(env.post('applyFloorMove', { planId: preview.planId }).error, /confirm the move/i);
  assert.deepEqual(env.post('applyFloorMove', { planId: preview.planId }), { ok: true, moved: 4 });
  assert.equal(env.batchCalls(), 1);
  assert.deepEqual(env.sheets().Config.rows[2], ['Floors', '2~Upper floor~5~0~Coming soon|3~Terrace~10~1~Closed']);
  assert.deepEqual(env.sheets().Config.rows.at(-1), ['Floor1Locked', '1']);
  const assignments = new Map(preview.moves.map(move => [move.memberId, move.to]));
  assert.deepEqual(env.sheets().Members.rows, baseline.Members.rows.map(row => row.map((value, i) => i === 2 && assignments.has(row[0]) ? assignments.get(row[0]) : value)));
  assert.deepEqual(env.sheets().Members_Archive, baseline.Members_Archive);
  assert.deepEqual(env.sheets().Revenue_History, baseline.Revenue_History);
  assert.deepEqual(env.sheets().Floor_Migrations.rows.slice(1).map(row => row.slice(2)), [
    ['A', 'LIB1', 'F2_4', 'FULL', 'Active'], ['B', 'LIB2', 'F2_2', 'S1', 'Active'],
    ['C', 'LIB2', 'F2_2', 'S2', 'Pending'], ['D', 'LIB3', 'F2_1', 'S1', 'Active']
  ]);
});

test('insufficient capacity, stale previews, formula cells and rejected batches preserve every sheet', () => {
  const env = fixture();
  env.sheets().Config.rows[2][1] = '2~Upper floor~1~1';
  const small = structuredClone(env.sheets());
  assert.match(env.post('previewFloorMove').error, /compatible seats/);
  assert.deepEqual(env.sheets(), small);

  env.sheets().Config.rows[2][1] = floors;
  const firstPlan = env.post('previewFloorMove');
  env.sheets().Config.rows[3][1] += ',F2_4:Reserved';
  const changed = structuredClone(env.sheets());
  assert.match(env.post('applyFloorMove', { planId: firstPlan.planId }).error, /have changed/);
  assert.deepEqual(env.sheets(), changed);

  const plan = env.post('previewFloorMove');
  env.sheetFormulas.set('Members:2:3', '=A2');
  assert.match(env.post('applyFloorMove', { planId: plan.planId }).error, /formulas/);
  assert.deepEqual(env.sheets(), changed);
  env.sheetFormulas.clear();

  env.context.failBatch = true;
  assert.match(env.post('applyFloorMove', { planId: plan.planId }).error, /confirm the move/i);
  assert.deepEqual(env.sheets(), changed);
  env.context.failBatch = false;
  assert.equal(env.post('applyFloorMove', { planId: plan.planId }).moved, 4);
});

test('locks Floor 1 only after clearance, blocks stale assignments, and allows reopening', () => {
  const env = fixture();
  assert.match(env.post('setFloor1Lock', { locked: '1' }).error, /still has seat assignments/);
  const { planId } = env.post('previewFloorMove');
  assert.equal(env.get('applyFloorMove', { planId }).error, 'forbidden');
  assert.equal(env.post('applyFloorMove', { planId }, '').error, 'forbidden');
  assert.equal(env.post('applyFloorMove', { planId }).moved, 4);
  assert.match(env.post('newMember', { memberId: 'new', seat: 'lib1', shift: 'S1' }, '').error, /floor is locked/i);
  assert.match(env.post('newMember', { memberId: 'new', seat: 'F2_2', shift: 'S2' }, '').error, /already held/);
  assert.match(env.post('updateMember', { memberId: 'B', seat: 'LIB2' }).error, /floor is locked/i);
  assert.match(env.post('reassignSeat', { memberId: 'B', seat: 'LIB1', shift: 'S1' }).error, /floor is locked/i);
  assert.match(env.post('restoreMember', { memberId: 'F' }).error, /floor is locked/i);
  assert.match(env.post('updateConfig', { key: 'Floors', value: floors.replace('10~1', '10~0') }).error, /currently held/);
  const enrollment = { memberId: 'new', seat: 'F2_5', shift: 'S1', expiryDate: '2027-01-01 23:59:59' };
  assert.equal(env.post('newMember', enrollment, ''), 'new');
  assert.equal(env.post('newMember', enrollment, ''), 'duplicate-id-skipped');
  assert.equal(env.sheets().Members.rows.filter(row => row[0] === 'new').length, 1);
  assert.deepEqual(env.post('setFloor1Lock', { locked: '0' }), { ok: true });
  assert.equal(env.post('restoreMember', { memberId: 'F' }), 'updated');
});

test('allows both floors to open and preserves the last open floor', () => {
  const env = fixture([headers]);
  const config = value => env.post('updateConfig', { key: 'Floors', value });
  assert.match(env.post('setFloor1Lock', { locked: '1' }).error, /at least one floor open/);
  assert.equal(config(floors.replace('5~1', '5~0')), 'updated');
  assert.equal(env.context.isLockedFloorSeat_('LIB1'), false);
  assert.equal(env.context.isLockedFloorSeat_('F2_1'), false);
  assert.deepEqual(env.post('setFloor1Lock', { locked: '1' }), { ok: true });
  const beforeRejected = structuredClone(env.sheets());
  assert.match(config(floors).error, /at least one floor open/);
  assert.match(config('3~Terrace~10~1~Closed').error, /at least one floor open/);
  assert.deepEqual(env.sheets(), beforeRejected);
  assert.deepEqual(env.post('setFloor1Lock', { locked: '0' }), { ok: true });
  assert.equal(config(floors), 'updated');
  assert.equal(config(''), 'updated');
  assert.match(env.post('setFloor1Lock', { locked: '1' }).error, /at least one floor open/);
});

test('opens Floor 2 while locking Floor 1 even when the move has zero assignments', () => {
  const env = fixture([headers]);
  const plan = env.post('previewFloorMove');
  assert.deepEqual(plan.moves, []);
  assert.deepEqual(env.post('applyFloorMove', { planId: plan.planId }), { ok: true, moved: 0 });
  assert.deepEqual(env.post('applyFloorMove', { planId: plan.planId }), { ok: true, moved: 0 });
  assert.match(env.post('previewFloorMove').error, /already locked/);
  assert.equal(env.context.isLockedFloorSeat_('LIB1'), true);
  assert.equal(env.context.isLockedFloorSeat_('F2_1'), false);
});

test('moves Floor 2 to a reopened Floor 1 using its configured seat prefix', () => {
  const env = fixture();
  const config = env.sheets().Config.rows;
  config[2][1] = floors.replace('5~1', '5~0');
  config[4][1] = 'lib';
  config.push(['SeatCapacity', '5'], ['Floor1Locked', '1'], ['Floor1Name', 'Ground floor']);
  const before = structuredClone(env.sheets());
  const plan = env.post('previewFloorMove', { sourceFloor: 2 });
  assert.equal(plan.ok, true);
  assert.equal(plan.sourceFloor, 2);
  assert.equal(plan.source, 'Upper floor');
  assert.equal(plan.destination, 'Ground floor');
  assert.deepEqual([plan.occupiedBefore, plan.occupiedAfter, plan.destinationCapacity], [3, 3, 5]);
  assert.deepEqual(plan.moves.map(move => [move.memberId, move.to, move.shift]), [['E', 'lib3', 'S2']]);
  assert.deepEqual(env.sheets(), before);
  assert.match(env.post('applyFloorMove', { planId: plan.planId, sourceFloor: 1 }).error, /have changed/);
  assert.deepEqual(env.sheets(), before);
  const request = { planId: plan.planId, sourceFloor: 2 };
  assert.deepEqual(env.post('applyFloorMove', request), { ok: true, moved: 1 });
  assert.deepEqual(env.post('applyFloorMove', request), { ok: true, moved: 1 });
  assert.equal(env.batchCalls(), 1);
  assert.equal(env.context.isLockedFloorSeat_('LIB1'), false);
  assert.equal(env.context.isLockedFloorSeat_('F2_1'), true);
  assert.deepEqual(env.sheets().Members.rows[5], before.Members.rows[5].map((v, i) => i === 2 ? 'lib3' : v));
});

test('keeps one physical seat unassigned, including when different shifts can share', () => {
  const env = fixture([
    headers,
    ['A', 'First shift', 'LIB1', 'S1', 600, '2026-11-01', 'Active'],
    ['B', 'Second shift', 'F2_2', 'S2', 0, '2026-11-02', 'Pending']
  ]);
  env.sheets().Config.rows.push(['SeatCapacity', '2']);
  const request = { sourceFloor: 2 };
  const shiftPlan = env.post('previewFloorMove', request);
  assert.equal(shiftPlan.ok, true);
  assert.equal(shiftPlan.occupiedAfter, 1);
  assert.equal(shiftPlan.moves[0].to, 'LIB1');
  env.sheets().Members.rows[2][3] = 'FULL';
  const before = structuredClone(env.sheets());
  assert.match(env.post('previewFloorMove', request).error, /below its 2-seat capacity/);
  assert.match(env.post('applyFloorMove', { ...request, planId: shiftPlan.planId }).error, /have changed/);
  assert.deepEqual(env.sheets(), before);
  assert.equal(env.batchCalls(), 0);
});

test('applies the new capacity rule in the forward direction while keeping the legacy API default', () => {
  const env = fixture([
    headers,
    ['A', 'Current floor 1 member', 'LIB2', 'FULL', 600, '2026-11-01', 'Active'],
    ['B', 'Current floor 2 member', 'F2_1', 'FULL', 0, '2026-11-02', 'Pending']
  ]);
  env.sheets().Config.rows[2][1] = '2~Upper floor~2~0';
  assert.match(env.post('previewFloorMove', { sourceFloor: 1 }).error, /below its 2-seat capacity/);
  assert.match(env.post('previewFloorMove', { sourceFloor: 3 }).error, /choose floor 1 or floor 2/i);
  const plan = env.post('previewFloorMove');
  assert.equal(plan.ok, true);
  assert.equal(plan.occupiedAfter, 2);
  assert.equal(plan.moves[0].to, 'F2_2');
});
