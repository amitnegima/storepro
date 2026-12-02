const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const XLSX = require('../../vendor/sheetjs-0.20.3.mini.js');

const report = vm.createContext({
  TextDecoder, TextEncoder,
  E: value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../assets/library/revenue-report.js'), 'utf8'), report);

const archived = {
  cycle: { done: true, start: new Date(2026, 9, 26), end: new Date(2026, 10, 25), revenue: 200, discount: 11, val: 225, count: 4 },
  rows: [{ name: '=Fictional Member', seat: '007', floorNo: 1, paid: 100, discount: 5 }]
};
const current = {
  cycle: { done: false, start: new Date(2026, 10, 26), end: new Date(2026, 11, 25), revenue: 300, discount: 50, val: 400, count: 5 },
  rows: [{ name: 'Fictional upper floor member', seat: 'F2_7', floorNo: 2, paid: 300, discount: 50, due: 50 },
    { name: 'Fictional unassigned member', paid: 0, discount: 0, due: 0 }],
  outlook: { collected: 350, extras: 0, booked: 400, outstanding: 50, renewals: [], renewalAmt: 0, projected: 400 }
};
const generated = new Date(2026, 11, 1);

function roundTrip(entries, options, allMonths) {
  const workbook = report.revenueWorkbook_(XLSX, entries, '₹', {library: 'Example Library', generated, options, allMonths});
  const bytes = report.reportWorkbookBytes_(XLSX, workbook);
  return XLSX.read(bytes, { cellNF: true, cellStyles: true });
}

test('revenue workbook preserves snapshot totals, numeric dates and filters through XLSX serialization', () => {
  const workbook = roundTrip([archived, current], { brand: 'Example Group' }, true);
  assert.deepEqual(workbook.SheetNames, ['Overview', 'Cycle summary', 'Member payments']);
  const overview = workbook.Sheets.Overview;
  const summary = workbook.Sheets['Cycle summary'];
  const members = workbook.Sheets['Member payments'];
  assert.equal(overview.B2.v, 'Example Group');
  assert.equal(overview.B5.v, 'Confidential');
  assert.equal(overview.B9.f, "SUM('Cycle summary'!C2:C3)");
  assert.equal(overview.B9.v, 500);
  assert.equal(overview.B11.v, 575);
  assert.equal(overview.B12.v, 50);
  assert.equal(summary['!autofilter'].ref, 'A1:Q3');
  assert.equal(summary.E2.v, 225);
  assert.equal(summary.H2, undefined);
  assert.equal(summary.I3.z, '0.0%');
  assert.equal(summary.P3.w, '26 Nov 2026');
  assert.equal(summary.P3.t, 'n');
  assert.equal(members.B2.t, 's');
  assert.equal(members.B2.v, '=Fictional Member');
  assert.equal(members.C2.v, '007');
  assert.equal(members['!autofilter'].ref, 'A1:J4');
  assert.equal(members.D1.v, 'Floor No.');
  assert.equal(members.D2.t, 'n');
  assert.equal(members.D2.v, 1);
  assert.equal(members.D3.v, 2);
  assert.equal(members.D4, undefined);
  assert.equal(members.D3.s.fgColor.rgb, 'E6EDF4');
  assert.equal(members.D1.s.fgColor.rgb, '203247');
});

test('revenue PDF shows current floor numbers for archived and current cycles and leaves unassigned rows without a number', () => {
  const html = report.revenueReportHtml_([archived, current], 'Example Library', '₹', generated, true);
  assert.equal((html.match(/>Floor No\.<\/th>/g) || []).length, 2);
  assert.match(html, /<td>007<\/td><td class="floor">1<\/td>/);
  assert.match(html, /<td>F2_7<\/td><td class="floor">2<\/td>/);
  assert.match(html, /Fictional unassigned member<\/td><td>-<\/td><td class="floor">-<\/td>/);
  assert.match(html, /Seat and floor show the current assignment\./);
});

test('summary-only exports omit member records and keep footer customization as literal text', () => {
  const options = { brand: ' ', classification: '', footerNote: 'Review </style><img src=example>', includeMembers: false };
  const workbook = roundTrip([archived], options, false);
  assert.deepEqual(workbook.SheetNames, ['Overview', 'Cycle summary']);
  assert.equal(workbook.Sheets.Overview.B2.v, 'Example Library');
  assert.equal(workbook.Sheets.Overview.B5, undefined);
  assert.equal(workbook.Sheets.Overview.B6.v, 'Summary only');
  assert.equal(workbook.Sheets['Cycle summary'].N2.v, 1);

  const html = report.revenueReportHtml_([archived], 'Example Library', '₹', generated, false, options);
  assert.match(html, /@bottom-left/);
  assert.match(html, /counter\(page\).*counter\(pages\)/);
  assert.match(html, /Review &lt;\/style&gt;&lt;img src=example&gt;/);
  assert.doesNotMatch(html, /<img|Fictional Member|Confidential|Member payment details/);
});
