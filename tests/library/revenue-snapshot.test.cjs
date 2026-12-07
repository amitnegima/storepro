'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../scripts/library-apps-script.js'), 'utf8');
const dashboard = fs.readFileSync(path.join(__dirname, '../../assets/library/dashboard.js'), 'utf8');

test('completed cycle cannot be overwritten by legacy re-snapshot actions', () => {
  const ctx = vm.createContext({});
  vm.runInContext(source, ctx);
  for (const result of [ctx.forceSnapshotCycle_(), ctx.resnapshotCycleForDate_('2026-11-10')]) {
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'completed-cycle-locked');
  }
  assert.doesNotMatch(dashboard, /action:'resnapshotCycleForDate'|action:'forceSnapshotCycle'/);
});

test('rollover saves a completed cycle once and preserves its original total', () => {
  function FixedDate(...args) { return args.length ? new Date(...args) : new Date(2026, 10, 26, 12); }
  FixedDate.prototype = Date.prototype;
  const rows = [['CycleLabel'], ['Sep 26–Oct 25']];
  const history = { getDataRange: () => ({ getValues: () => rows }), appendRow: row => rows.push(row) };
  const ctx = vm.createContext({ Date: FixedDate, Utilities: { formatDate(d) { return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); } } });
  vm.runInContext(source, ctx);
  ctx.getOrCreateRevenueHistorySheet_ = () => history;
  ctx.getMembersSheet_ = () => ({});
  let amount = 600;
  ctx.membersIndex_ = () => ({ idx: { Status: 0, PaymentDate: 1, StartDate: 2, TotalPaid: 3, Discount: 4 }, rows: [['Active', '2026-11-10', '2026-11-10', amount, 25]] });
  assert.equal(ctx.snapshotCycle_().revenue, 600);
  amount = 0;
  assert.equal(ctx.snapshotCycle_().skipped, true);
  assert.equal(rows.length, 3);
  assert.equal(rows[2][3], 600);
});
