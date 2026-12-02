/* Library starter workbook. Keep the live member sheets empty; examples are opt-in. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../../../vendor/sheetjs-0.20.3.mini.js'));
  } else {
    root.StoreProLibraryWorkbook = factory(root.XLSX);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XLSX) {
  'use strict';

  const MEMBER_HEADERS = [
    'MemberID', 'EnrolledAt', 'Name', 'FatherName', 'Phone', 'DOB',
    'Email', 'Aadhar', 'Preparation', 'ExamDetails', 'PhotoURL',
    'Plan', 'StartDate', 'ExpiryDate', 'Seat', 'Shift',
    'TotalPaid', 'Discount', 'PaymentDate', 'Status', 'LastReminderSent', 'Notes',
    'AadharPhotoURL', 'EnrollmentMode'
  ];
  const ARCHIVE_HEADERS = MEMBER_HEADERS.concat(['ArchivedReason', 'ArchivedAt']);

  function tableRows(rows, name) {
    if (!Array.isArray(rows) || !rows.length || rows.some(row => !Array.isArray(row))) {
      throw new Error(`${name} must include a header row and its table rows.`);
    }
    return rows;
  }

  function sheet(rows, widths, filter) {
    // Explicit cell types keep names, phones, dates and formula-like text literal.
    const cells = rows.map(row => row.map(value => {
      if (typeof value === 'number' && Number.isFinite(value)) return { t: 'n', v: value };
      return { t: 's', v: value == null ? '' : String(value), z: '@' };
    }));
    const result = XLSX.utils.aoa_to_sheet(cells);
    result['!cols'] = widths.map(wch => ({ wch }));
    if (filter) result['!autofilter'] = { ref: result['!ref'] };
    return result;
  }

  function dateText(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function dayOffset(date, days) {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    result.setDate(result.getDate() + days);
    return result;
  }

  function demoMembers(config, products, now) {
    const columns = products[0].map(name => String(name).trim().toLowerCase());
    const read = (row, key) => row[columns.indexOf(key)];
    const plans = products.slice(1).filter(row => String(read(row, 'name') || '').trim());
    if (!plans.length) throw new Error('Add at least one membership plan before creating sample members.');
    const prefix = config.get('seatprefix') || 'S';
    const capacity = Math.max(1, Number(config.get('seatcapacity')) || 1);
    const count = Math.max(1, Number(config.get('shiftcount')) || 1);
    const allowedShifts = Array.from({ length: Math.min(count, 4) }, (_, index) => `S${index + 1}`);
    if (String(config.get('enablefullday')).toLowerCase() === 'yes') allowedShifts.push('FULL');
    const fullDayPlan = plans.find(row => String(read(row, 'shift') || '').toUpperCase().split('|').includes('FULL'));
    const selectedPlans = [plans[0], fullDayPlan || plans[1] || plans[0]];
    return [MEMBER_HEADERS, ...selectedPlans.map((plan, index) => {
      const offered = String(read(plan, 'shift') || '').toUpperCase().split('|').map(code => code.trim());
      const shift = offered.find(code => allowedShifts.includes(code)) || allowedShifts[0];
      const duration = Math.max(1, parseInt(read(plan, 'duration'), 10) || 30);
      const isPastExample = index === 1 && capacity === 1;
      const start = isPastExample ? dayOffset(now, -duration - 1) : dayOffset(now, 0);
      const paid = index === 0 || isPastExample;
      const record = {
        MemberID: `DEMO-00${index + 1}`,
        EnrolledAt: dateText(start),
        Name: index === 0 ? 'Demo Member One' : 'Demo Member Two',
        Plan: String(read(plan, 'name')),
        StartDate: dateText(start),
        ExpiryDate: dateText(dayOffset(start, duration)),
        Seat: `${prefix}${Math.min(index + 1, capacity)}`,
        Shift: shift,
        TotalPaid: paid ? Math.max(0, Number(read(plan, 'price')) || 0) : 0,
        Discount: 0,
        PaymentDate: paid ? dateText(start) : '',
        Status: isPastExample ? 'Expired' : index === 0 ? 'Active' : 'Pending',
        Notes: 'FICTIONAL SAMPLE — for a test copy only. Do not import into live Members.'
      };
      return MEMBER_HEADERS.map(key => record[key] == null ? '' : record[key]);
    })];
  }

  function build(options) {
    if (!XLSX || !XLSX.utils) throw new Error('The workbook exporter could not load. Refresh the page and try again.');
    const { configRows, productRows, includeSamples = true, now = new Date() } = options || {};
    const configTable = tableRows(configRows, 'Config');
    const productsTable = tableRows(productRows, 'Products');
    const config = new Map(configTable.slice(1).map(([key, value]) => [String(key).trim().toLowerCase(), value]));
    const generatedAt = new Date(now);
    if (!Number.isFinite(generatedAt.getTime())) throw new Error('A valid date is required to prepare the workbook.');
    const libraryName = String(config.get('shopname') || 'Your library');
    const startRows = [
      ['STOREPRO · LIBRARY STARTER', libraryName],
      ['Edition', 'Spreadsheet · free during early access'],
      ['Prepared', dateText(generatedAt)],
      ['Start with your own spreadsheet', 'Open this workbook in Excel, or upload it to Google Sheets.'],
      ['1 · Review your setup', 'Config contains library settings. Products contains your membership plans and example prices. Edit them before use.'],
      ['2 · Add your members', 'Members is intentionally empty. Keep its header row unchanged and add one member per row.'],
      ['3 · Keep your records', 'Update payments, dates, seats and statuses manually in Excel. Keep a backup of your workbook.'],
      ['Want online enrollment and the dashboard?', 'Return to Library setup and choose the assisted online setup option. The download alone does not activate a website.'],
      ['What online setup connects', 'Your Google Sheet, the library Apps Script deployment and your StorePro registry entry. These still need to be connected.'],
      ['Dashboard access', 'Set a unique private dashboard PIN during online setup. No shared PIN, account password or backend credential is included here.'],
      ['Config', 'Key/value settings. Keep this tab name and the Key / Value headers.'],
      ['Products', 'Membership plans. Keep this tab name and its column headers.'],
      ['Members', 'Live records only. Phone numbers, IDs and dates are text; use YYYY-MM-DD for dates.'],
      ['Members_Archive', 'Empty archive with the backend headers, including ArchivedReason and ArchivedAt.'],
      ['Demo Members', includeSamples ? 'Two fictional examples in a separate tab. Try them in a test copy only; Members remains empty.' : 'Not included. Your member sheets are empty and ready for your own records.'],
      ['Seat and shift codes', 'Seat identifies a physical seat. S1, S2, etc. in Shift identify time slots; FULL reserves the whole day when offered.'],
      ['Payments', 'TotalPaid is money received; Discount is a separate amount. Enter numeric amounts without a currency symbol.'],
      ['Cloud edition', 'Supabase / PostgreSQL is planned for a later release. It is not provisioned or connected by this workbook.'],
      ['Early-access offer', 'The spreadsheet edition is free for now. No end date or future paid plan is set in this workbook.']
    ];

    const workbook = XLSX.utils.book_new();
    workbook.Props = { Title: `${libraryName} · Library starter`, Author: 'StorePro', Subject: 'Spreadsheet library setup', CreatedDate: generatedAt };
    XLSX.utils.book_append_sheet(workbook, sheet(startRows, [43, 108]), 'Start Here');
    XLSX.utils.book_append_sheet(workbook, sheet(configTable, [30, 62], true), 'Config');
    const productWidths = productsTable[0].map(name => ({ name: 30, price: 14, description: 55, shift: 18, duration: 18 }[String(name).toLowerCase()] || 20));
    XLSX.utils.book_append_sheet(workbook, sheet(productsTable, productWidths, true), 'Products');
    const memberWidths = MEMBER_HEADERS.map(name => ({ Name: 26, Notes: 80, Plan: 30, PhotoURL: 32, AadharPhotoURL: 32 }[name] || Math.max(16, name.length + 3)));
    XLSX.utils.book_append_sheet(workbook, sheet([MEMBER_HEADERS], memberWidths, true), 'Members');
    XLSX.utils.book_append_sheet(workbook, sheet([ARCHIVE_HEADERS], memberWidths.concat([28, 20]), true), 'Members_Archive');
    if (includeSamples) XLSX.utils.book_append_sheet(workbook, sheet(demoMembers(config, productsTable, generatedAt), memberWidths, true), 'Demo Members');
    return workbook;
  }

  return Object.freeze({ build });
});
