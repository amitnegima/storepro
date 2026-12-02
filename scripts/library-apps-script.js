// ═══════════════════════════════════════════════════════════════════
// StorePro · Library v2 backend (paired with enroll.html + dash.html)
//
// One deployment per tenant Google Sheet. Mirrors the auth + shape of
// scripts/store-apps-script.js but writes to a fresh `Members` tab so
// the existing v1 library.html → Orders flow stays untouched.
//
// Sheets read/written:
//   Config           — key/value tenant settings (case/whitespace insensitive)
//   Products         — plans + add-ons (same schema as v1)
//   Members          — one row per enrolled student (active + soft-deleted)
//   Members_Archive  — older rows, moved on demand (older than ArchiveAfterDays)
//
// VERSION marker — bump when you ship breaking changes. Dashboard fetches
// this via the `version` action and warns the shopkeeper if it's older than
// expected (so they know to redeploy after pulling new code).
// ═══════════════════════════════════════════════════════════════════
var SCRIPT_VERSION = 14;  // 14: Faster attendance date filtering.

var MEMBERS_HEADERS = [
  'MemberID', 'EnrolledAt', 'Name', 'FatherName', 'Phone', 'DOB',
  'Email', 'Aadhar', 'Preparation', 'ExamDetails', 'PhotoURL',
  'Plan', 'StartDate', 'ExpiryDate', 'Seat', 'Shift',
  'TotalPaid', 'Discount', 'PaymentDate', 'Status', 'LastReminderSent', 'Notes',
  'AadharPhotoURL', 'EnrollmentMode'
];

// ─── Entry points ───────────────────────────────────────────────

function doGet(e) {
  if (!e || !e.parameter) return ok('Library v2 API active. version=' + SCRIPT_VERSION);
  var p = e.parameter;
  var a = p.action || '';

  if (a === 'version')  return jsonOut_({ version: SCRIPT_VERSION });
  if (a === 'newMember') {
    var saved = withLibraryWriteLock_(function() { return saveMember_(p); });
    return typeof saved === 'object' ? jsonOut_(saved) : ok(saved);
  }
  if (a === 'newComplaint') { saveComplaint_(p); return ok('Complaint saved'); }
  if (a === 'updateComplaintStatus') return ok(updateComplaintStatus_(p.complaintId || '', p.status || ''));
  if (a === 'verifyPin') {
    if (verifyDashboardPin_(p.pin || '')) return jsonOut_({ ok: true, token: getDashboardToken_() });
    return jsonOut_({ ok: false });
  }
  if (a === 'verifyToken') {
    var stored = PropertiesService.getScriptProperties().getProperty('DASHBOARD_TOKEN') || '';
    if (!stored) return jsonOut_({ ok: true, legacy: true });
    return jsonOut_({ ok: verifyDashboardToken_(p.token, true) });
  }

  if (a === 'getAttendance' || a === 'checkInMember') {
    if (!e.postData || !verifyDashboardToken_(p.token, true)) return forbidden_();
    try {
      return jsonOut_(a === 'getAttendance' ? getAttendance_(p.date) :
        withLibraryWriteLock_(function() { return checkInMember_(p.memberId); }));
    } catch (err) {
      console.error(err);
      return jsonOut_({ error: 'Could not access the attendance sheet. Check its setup and try again.' });
    }
  }

  if (['previewFloorMove', 'applyFloorMove', 'setFloor1Lock'].indexOf(a) >= 0) {
    if (!verifyDashboardToken_(p.token, true)) return forbidden_();
    if (a === 'previewFloorMove') return jsonOut_(floorMove_(p, false));
    if (!e.postData) return forbidden_();
    if (a === 'setFloor1Lock' && p.locked !== '1' && p.locked !== '0') return jsonOut_({ error: 'Choose whether to lock or open Floor 1.' });
    return jsonOut_(withLibraryWriteLock_(function() {
      return a === 'applyFloorMove' ? floorMove_(p, true) : setFloor1Lock_(p.locked === '1');
    }));
  }

  if (!verifyDashboardToken_(p.token)) return forbidden_();

  if (['updateMember', 'updateMemberStatus', 'deleteMember', 'restoreMember', 'approveMember',
       'rejectMember', 'reassignSeat', 'updateConfig', 'archiveOld', 'renewMember', 'archiveSnapshot'].indexOf(a) >= 0) {
    var result = withLibraryWriteLock_(function() { return libraryWrite_(a, p); });
    return typeof result === 'object' ? jsonOut_(result) : ok(result);
  }

  if (a === 'extendMember')       return ok(extendMember_(p.memberId, parseInt(p.days, 10) || 0));
  if (a === 'runRemindersNow')    return jsonOut_(dailyExpiryReminders());
  if (a === 'sendTestSms')        return jsonOut_(sendTestSms_(p.phone || '', p.message || ''));
  if (a === 'sendTestEmail')      return jsonOut_(sendTestEmail_(p.email || '', p.message || ''));
  if (a === 'sendFeeReminderEmail') return jsonOut_(sendFeeReminderEmail_(p.memberId || ''));
  if (a === 'sendRenewalEmail')     return jsonOut_(sendRenewalEmail_(p.memberId || '', p.customMsg || ''));
  if (a === 'lockPlan')             return ok(lockPlan_(p.planName || '', p.locked || ''));
  if (a === 'changePin')            return jsonOut_(changePin_(p.oldPin || '', p.newPin || ''));
  if (a === 'restorePayments')      return jsonOut_(restorePaymentsFromArchive_());
  if (a === 'snapshotCycle')        return jsonOut_(snapshotCycle_());
  if (a === 'forceSnapshotCycle')   return jsonOut_(forceSnapshotCycle_());
  if (a === 'resnapshotCycleForDate') return jsonOut_(resnapshotCycleForDate_(p.date || ''));
  if (a === 'backfillRevenue')      return jsonOut_(backfillRevenue_());
  if (a === 'getRevenueSummary')    return jsonOut_(getRevenueSummary_());
  return ok('Library v2 API active.');
}

function withLibraryWriteLock_(write) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { error: 'Library records are busy. Please try again.' };
  try {
    var result = write();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function libraryWrite_(action, p) {
  if (action === 'updateMember') return updateMember_(p);
  if (action === 'updateMemberStatus') return updateMemberStatus_(p.memberId, p.newStatus || '');
  if (action === 'deleteMember') return updateMemberStatus_(p.memberId, 'Deleted');
  if (action === 'restoreMember' || action === 'approveMember') return updateMemberStatus_(p.memberId, 'Active');
  if (action === 'rejectMember') return deleteMemberRow_(p.memberId);
  if (action === 'reassignSeat') return reassignSeat_(p.memberId, p.seat || '', p.shift || '');
  if (action === 'updateConfig') return updateConfig_(p.key, p.value || '');
  if (action === 'archiveOld') return archiveOldMembers_();
  if (action === 'renewMember') {
    var member = getMemberRow_(p.memberId);
    if (!member) return 'not-found';
    var error = reactivationSeatError_(member.row, member.idx, 'Active');
    if (error) return { error: error };
    archiveMemberSnapshot_(p.memberId, 'Renewed');
    var paidNow = parseFloat(String(p.totalPaid || '').replace(/[^\d.]/g, '')) || 0;
    return updateMember_({memberId:p.memberId, startDate:p.startDate, expiryDate:p.expiryDate, plan:p.plan||'', status:'Active', totalPaid:String(paidNow), discount:String(parseFloat(String(p.discount || '').replace(/[^\d.]/g, '')) || 0), paymentDate:paidNow > 0 ? (p.paymentDate || '') : ''});
  }
  if (action === 'archiveSnapshot') {
    var result = archiveMemberSnapshot_(p.memberId, p.reason || 'Manual');
    return { ok: result === 'archived', result: result };
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData) return ok('No data received');
    var d = JSON.parse(e.postData.contents);
    return doGet({ parameter: d, postData: e.postData });
  } catch (err) {
    return ok('Error: ' + err);
  }
}

function ok(msg)        { return ContentService.createTextOutput(String(msg == null ? '' : msg)); }
function jsonOut_(obj)  { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function forbidden_()   { return jsonOut_({ error: 'forbidden', hint: 'Re-enter PIN.' }); }

// Attendance lives outside the library workbook, which also serves public sheet reads.
var ATTENDANCE_PROPERTY = 'ATTENDANCE_SPREADSHEET_ID';
var ATTENDANCE_HEADERS = ['Checked in at', 'Member ID'];

function setupAttendance() {
  var result = withLibraryWriteLock_(function() {
    var props = PropertiesService.getScriptProperties();
    var sheet = getAttendanceSheet_();
    if (sheet) return { url: sheet.getParent().getUrl() };
    var spreadsheet = SpreadsheetApp.create('Attendance - ' + SpreadsheetApp.getActiveSpreadsheet().getName());
    spreadsheet.setSpreadsheetTimeZone('Asia/Kolkata');
    sheet = spreadsheet.getSheets()[0];
    sheet.setName('Attendance');
    sheet.getRange(1, 1, 1, ATTENDANCE_HEADERS.length).setValues([ATTENDANCE_HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm:ss');
    sheet.getRange('B:B').setNumberFormat('@');
    SpreadsheetApp.flush();
    props.setProperty(ATTENDANCE_PROPERTY, spreadsheet.getId());
    return { url: spreadsheet.getUrl() };
  });
  if (result.error) throw new Error(result.error);
  Logger.log('Private attendance spreadsheet: ' + result.url);
  return result.url;
}

function getAttendanceSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty(ATTENDANCE_PROPERTY);
  if (!id) return null;
  if (id === SpreadsheetApp.getActiveSpreadsheet().getId()) throw new Error('Attendance needs a separate private spreadsheet.');
  var sheet = SpreadsheetApp.openById(id).getSheetByName('Attendance');
  if (!sheet || sheet.getRange(1, 1, 1, ATTENDANCE_HEADERS.length).getValues()[0].join('|') !== ATTENDANCE_HEADERS.join('|')) {
    throw new Error('Attendance sheet has unexpected columns.');
  }
  return sheet;
}

function attendanceRows_(sheet, day) {
  var count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  var start = Date.parse(day + 'T00:00:00+05:30');
  var end = start + 86400000;
  return sheet.getRange(2, 1, count, ATTENDANCE_HEADERS.length).getValues().filter(function(row) {
    return row[0] instanceof Date && row[0].getTime() >= start && row[0].getTime() < end;
  }).map(function(row) {
    return { memberId: String(row[1]), time: Utilities.formatDate(row[0], 'Asia/Kolkata', 'HH:mm:ss') };
  });
}

function getAttendance_(requestedDate) {
  var today = fmtDate_(new Date());
  var day = requestedDate === undefined || requestedDate === '' ? today : String(requestedDate);
  var date = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(day + 'T00:00:00Z') : null;
  if (!date || isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day || day > today) {
    return { error: 'Choose a valid attendance date on or before today.' };
  }
  var sheet = getAttendanceSheet_();
  if (!sheet) return { error: 'attendance_not_configured' };
  return { ok: true, date: day, entries: attendanceRows_(sheet, day).sort(function(a, b) { return b.time.localeCompare(a.time); }) };
}

function membershipDay_(value) {
  var date = parseDate_(value);
  return date ? fmtDate_(date) : '';
}

function checkInMember_(memberId) {
  memberId = String(memberId || '').trim();
  if (!/^[a-z0-9][a-z0-9._ -]{0,127}$/i.test(memberId)) return { error: 'Invalid membership card ID.' };
  var sheet = getAttendanceSheet_();
  if (!sheet) return { error: 'attendance_not_configured' };
  var now = new Date(), day = fmtDate_(now);
  var previous = attendanceRows_(sheet, day).find(function(entry) { return entry.memberId === memberId; });
  if (previous) return { ok: true, alreadyRecorded: true, date: day, time: previous.time };
  var member = getMemberRow_(memberId);
  if (!member) return { error: 'Member not found in this library.' };
  var row = member.row, idx = member.idx;
  if (String(row[idx.Status] || '').trim().toLowerCase() !== 'active') return { error: 'Only active members can check in.' };
  var expiry = membershipDay_(row[idx.ExpiryDate]), start = membershipDay_(row[idx.StartDate]);
  if (!expiry || (row[idx.StartDate] && !start)) return { error: 'Check the member’s start and expiry dates.' };
  if (start && day < start) return { error: 'This membership has not started yet.' };
  if (day > expiry) return { error: 'This membership has expired.' };
  var next = sheet.getLastRow() + 1;
  if (next > sheet.getMaxRows()) sheet.insertRowsAfter(next - 1, 100);
  sheet.getRange(next, 2).setNumberFormat('@');
  sheet.getRange(next, 1, 1, ATTENDANCE_HEADERS.length).setValues([[now, memberId]]);
  return { ok: true, alreadyRecorded: false, date: day, time: Utilities.formatDate(now, 'Asia/Kolkata', 'HH:mm:ss') };
}

// ─── Members sheet helpers ──────────────────────────────────────

function getMembersSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Members');
  if (!sh) {
    sh = ss.insertSheet('Members');
    sh.getRange(1, 1, 1, MEMBERS_HEADERS.length).setValues([MEMBERS_HEADERS]);
    sh.getRange(1, 1, 1, MEMBERS_HEADERS.length).setFontWeight('bold').setBackground('#0f766e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    // Force every column text-format so phone numbers and dates don't get auto-cast.
    sh.getRange(2, 1, sh.getMaxRows() - 1, MEMBERS_HEADERS.length).setNumberFormat('@');
  }
  return sh;
}

var ARCHIVE_EXTRA = ['ArchivedReason', 'ArchivedAt'];

function getArchiveSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Members_Archive');
  var fullHeaders = MEMBERS_HEADERS.concat(ARCHIVE_EXTRA);
  if (!sh) {
    sh = ss.insertSheet('Members_Archive');
    sh.getRange(1, 1, 1, fullHeaders.length).setValues([fullHeaders]);
    sh.getRange(1, 1, 1, fullHeaders.length).setFontWeight('bold').setBackground('#475569').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, sh.getMaxRows() - 1, fullHeaders.length).setNumberFormat('@');
  } else {
    // Ensure ArchivedReason / ArchivedAt columns exist on existing sheets
    var hdrs = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    ARCHIVE_EXTRA.forEach(function(col) {
      if (hdrs.indexOf(col) < 0) {
        var c = sh.getLastColumn() + 1;
        sh.getRange(1, c).setValue(col).setFontWeight('bold').setBackground('#475569').setFontColor('#ffffff');
        sh.getRange(2, c, sh.getMaxRows() - 1, 1).setNumberFormat('@');
        hdrs.push(col);
      }
    });
  }
  return sh;
}

function archiveMemberSnapshot_(memberId, reason) {
  if (!memberId) return 'missing-memberId';
  var src = getMembersSheet_();
  var info = membersIndex_(src);
  var idCol = info.idx['MemberID'];
  for (var i = 0; i < info.rows.length; i++) {
    if (String(info.rows[i][idCol] || '').trim() !== memberId) continue;
    var dst = getArchiveSheet_();
    var now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    var archiveRow = info.rows[i].slice(); // copy current row
    // Pad to MEMBERS_HEADERS length if needed
    while (archiveRow.length < MEMBERS_HEADERS.length) archiveRow.push('');
    archiveRow.push(reason || 'Manual');
    archiveRow.push(now);
    dst.appendRow(archiveRow);
    return 'archived';
  }
  return 'not-found';
}

function membersIndex_(sh) {
  var vals = sh.getDataRange().getValues();
  if (!vals.length) return { headers: MEMBERS_HEADERS.slice(), rows: [] };
  var headers = vals[0].map(function(h){ return String(h || '').trim(); });
  var idx = {};
  headers.forEach(function(h, i){ idx[h] = i; });
  return { headers: headers, idx: idx, rows: vals.slice(1) };
}

function colNum_(idxMap, key) {
  return (idxMap[key] != null ? idxMap[key] + 1 : -1);
}

// ─── saveMember_ ───────────────────────────────────────────────

// Decide the initial Status. Default: Pending, unless RequireApproval is
// explicitly switched off in Config. This is more defensive than checking
// for the literal "yes" — we accept anything that doesn't read as "off"
// and bias toward requiring approval (the safer default for shopkeepers).
function decideInitialStatus_(clientHint, isAuthenticated) {
  // Dashboard enrollments (authenticated via token) skip approval — the
  // shopkeeper IS the approver, so requiring them to approve their own
  // addition is redundant.
  if (isAuthenticated && clientHint === 'Active') return 'Active';

  var raw = String(getCfg_('RequireApproval','yes')||'').toLowerCase().trim();
  var disabled = (raw==='no'||raw==='false'||raw==='0'||raw==='off'||raw==='disable'||raw==='disabled');
  if (!disabled) return 'Pending';
  if (clientHint==='Pending' || clientHint==='Active') return clientHint;
  return 'Active';
}

function isLockedFloorSeat_(seat) {
  if (!String(seat == null ? '' : seat).trim()) return false;
  var floor = seatFloorNumber_(seat);
  if (floor === 1) return getCfg_('Floor1Locked', '') === '1';
  var entry = configuredFloorEntries_(getCfg_('Floors', '')).find(function(row) { return parseInt(row[0], 10) === floor; });
  return floorEntryLocked_(floor, entry, getCfg_('Slug', ''));
}

function saveMember_(p) {
  var sh = getMembersSheet_();
  var memberId = (p.memberId || '').toString().trim() ||
                 ('MEM-' + new Date().getTime().toString(36).toUpperCase());

  // Idempotency: same memberId within 1h is a retry, skip.
  if (isDuplicateMemberId_(memberId)) return 'duplicate-id-skipped';

  var isAuthenticated = !!(p.token && verifyDashboardToken_(p.token));
  var enrolledAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  // Use actual sheet headers so existing sheets without a Discount column
  // don't get values shifted into wrong columns.
  var info = membersIndex_(sh);
  if (info.rows.some(function(row) { return String(row[info.idx.MemberID] || '').trim() === memberId; })) return 'duplicate-id-skipped';
  var error = seatAssignmentError_(p.seat, p.shift, info);
  if (error) return { error: error };
  var actualHeaders = info.headers.length ? info.headers : MEMBERS_HEADERS;
  var row = actualHeaders.map(function(h){
    switch (h) {
      case 'MemberID':         return memberId;
      case 'EnrolledAt':       return enrolledAt;
      case 'Name':             return p.name || '';
      case 'FatherName':       return p.fatherName || '';
      case 'Phone':            return p.phone || '';
      case 'DOB':              return p.dob || '';
      case 'Email':            return p.email || '';
      case 'Aadhar':           return p.aadhar || '';
      case 'AadharPhotoURL':   return p.aadharPhotoURL || '';
      case 'Preparation':      return p.preparation || '';
      case 'ExamDetails':      return p.examDetails || '';
      case 'PhotoURL':         return p.photoURL || '';
      case 'Plan':             return p.plan || '';
      case 'StartDate':        return p.startDate || '';
      case 'ExpiryDate':       return ensureEndOfDay_(p.expiryDate || computeExpiry_(p.startDate, p.plan));
      case 'Seat':             return p.seat || '';
      case 'Shift':            return p.shift || '';
      case 'TotalPaid':        return p.total || '';
      case 'Discount':         return p.discount || '';
      case 'PaymentDate':      return p.paymentDate || '';
      case 'Status':           return decideInitialStatus_(p.status || '', isAuthenticated);
      case 'LastReminderSent': return '';
      case 'Notes':            return p.notes || '';
      case 'EnrollmentMode':   return isAuthenticated ? 'Walk-in' : 'Online';
    }
    return '';
  });

  sh.appendRow(row);
  rememberMemberId_(memberId);

  // Optional shopkeeper alerts — best-effort, never block enrollment.
  try { sendNewMemberAlert_(row, actualHeaders); } catch (e) {}
  try { sendEnrollmentAlertEmail_(row, actualHeaders); } catch (e) {}

  return memberId;
}

function isDuplicateMemberId_(memberId) {
  var props = PropertiesService.getScriptProperties();
  var ring = (props.getProperty('RECENT_MEMBER_IDS') || '').split('|');
  var now = Date.now();
  var stillFresh = ring.filter(function(entry){
    var parts = entry.split(':'); if (parts.length !== 2) return false;
    return (now - parseInt(parts[1], 10)) < 60 * 60 * 1000;
  });
  return stillFresh.some(function(entry){ return entry.split(':')[0] === memberId; });
}

function rememberMemberId_(memberId) {
  var props = PropertiesService.getScriptProperties();
  var ring = (props.getProperty('RECENT_MEMBER_IDS') || '').split('|').filter(Boolean);
  ring.push(memberId + ':' + Date.now());
  if (ring.length > 50) ring = ring.slice(-50);
  try { props.setProperty('RECENT_MEMBER_IDS', ring.join('|')); } catch (e) {}
}

// ─── Plan duration → expiry date ──────────────────────────────

function computeExpiry_(startDateStr, planName) {
  var start = parseDate_(startDateStr) || new Date();
  var days = planDurationDays_(planName);
  if (!days) days = 30;
  var d = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
  d.setHours(23, 59, 59, 0);
  return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss');
}

function planDurationDays_(planName) {
  if (!planName) return 0;
  // Pull duration from Products sheet if present; otherwise infer from name.
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('Products') || ss.getSheetByName('Menu');
    if (sh) {
      var vals = sh.getDataRange().getValues();
      var hdr = vals[0].map(function(h){ return String(h||'').toLowerCase().replace(/\s+/g,''); });
      var ni = hdr.indexOf('name'), di = hdr.indexOf('duration');
      if (ni >= 0 && di >= 0) {
        for (var i = 1; i < vals.length; i++) {
          if (String(vals[i][ni]||'').trim().toLowerCase() === String(planName).trim().toLowerCase()) {
            var m = String(vals[i][di]||'').match(/(\d+)/);
            if (m) return parseInt(m[1], 10);
          }
        }
      }
    }
  } catch (e) {}
  var s = String(planName).toLowerCase();
  // Month-based plans first — catches "24-Hour Monthly", "3-Month", etc.
  // before any number-based day/hour pattern fires.
  if (/year|annual/.test(s)) return 365;
  if (/6.*month/.test(s)) return 180;
  if (/3.*month|quarter/.test(s)) return 90;
  if (/month/.test(s)) return 30;  // "Monthly", "24-Hour Monthly" → 30 days
  if (/week/.test(s)) return 7;
  // "24-hour" without "month" means a single 24-hour access slot = 1 day
  if (/24.*hour|hour.*24/.test(s)) return 1;
  if (/day|daily/.test(s)) return 1;
  return 30;
}

function parseDate_(s) {
  if (!s) return null;
  var d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function ensureEndOfDay_(dateStr) {
  if (!dateStr) return '';
  if (/\d{2}:\d{2}:\d{2}/.test(dateStr)) return dateStr;
  return String(dateStr).replace(/\s*$/, '') + ' 23:59:59';
}

// ─── Mutations ─────────────────────────────────────────────────

function updateMemberStatus_(memberId, newStatus) {
  if (!memberId || !newStatus) return 'missing-args';
  var sh = getMembersSheet_();
  var info = membersIndex_(sh);
  var idCol = info.idx['MemberID'], statusCol = info.idx['Status'];
  for (var i = 0; i < info.rows.length; i++) {
    if (String(info.rows[i][idCol] || '').trim() === memberId) {
      var error = reactivationSeatError_(info.rows[i], info.idx, newStatus, info);
      if (error) return { error: error };
      sh.getRange(i + 2, statusCol + 1).setValue(newStatus);
      return 'updated';
    }
  }
  return 'not-found';
}

function updateMember_(p) {
  if (!p.memberId) return 'missing-memberId';
  var sh = getMembersSheet_();
  var info = membersIndex_(sh);
  var idCol = info.idx['MemberID'];
  for (var i = 0; i < info.rows.length; i++) {
    var current = info.rows[i];
    if (String(current[idCol] || '').trim() !== p.memberId) continue;
    var currentSeat = current[info.idx.Seat];
    var currentShift = current[info.idx.Shift];
    var seat = p.seat != null ? p.seat : currentSeat;
    var shift = p.shift || currentShift;
    var status = current[info.idx.Status];
    var changed = seatKey_(seat) !== seatKey_(currentSeat) || seatShiftKey_(shift) !== seatShiftKey_(currentShift);
    if (changed || (holdsSeat_(p.status) && !holdsSeat_(status))) {
      var error = seatAssignmentError_(seat, shift, info, p.memberId, !holdsSeat_(p.status || status));
      if (error) return { error: error };
    }
    var row = i + 2;
    var set = function(key, val) {
      var col = info.idx[key];
      if (col != null && val != null) sh.getRange(row, col + 1).setValue(String(val));
    };
    if (p.name)            set('Name',        p.name);
    if (p.preparation != null) set('Preparation', p.preparation);
    if (p.examDetails != null) set('ExamDetails',  p.examDetails);
    if (p.phone)      set('Phone',       p.phone);
    if (p.email != null) set('Email',    p.email);
    if (p.fatherName != null) set('FatherName', p.fatherName);
    if (p.dob != null)    set('DOB',     p.dob);
    if (p.aadhar != null) set('Aadhar',  p.aadhar);
    if (p.plan)              set('Plan',       p.plan);
    if (p.shift)             set('Shift',      p.shift);
    if (p.seat != null)      set('Seat',       p.seat);
    if (p.totalPaid != null) set('TotalPaid',  p.totalPaid);
    if (p.paymentDate != null) {
      if (info.idx['PaymentDate'] == null) {
        var pdc = sh.getLastColumn() + 1;
        sh.getRange(1, pdc).setValue('PaymentDate').setFontWeight('bold').setBackground('#0f766e').setFontColor('#ffffff');
        sh.getRange(2, pdc, sh.getMaxRows() - 1, 1).setNumberFormat('@');
        info.idx['PaymentDate'] = pdc - 1;
      }
      set('PaymentDate', p.paymentDate);
    }
    if (p.discount != null) {
      if (info.idx['Discount'] == null) {
        var dc = sh.getLastColumn() + 1;
        sh.getRange(1, dc).setValue('Discount').setFontWeight('bold').setBackground('#0f766e').setFontColor('#ffffff');
        sh.getRange(2, dc, sh.getMaxRows() - 1, 1).setNumberFormat('@');
        info.idx['Discount'] = dc - 1;
      }
      set('Discount', p.discount);
    }
    if (p.photoURL != null)  set('PhotoURL',   p.photoURL);
    if (p.notes != null)     set('Notes',      p.notes);
    if (p.startDate)         set('StartDate',  p.startDate);
    if (p.expiryDate)        set('ExpiryDate', ensureEndOfDay_(p.expiryDate));
    if (p.status)            set('Status',     p.status);
    return 'updated';
  }
  return 'not-found';
}

function deleteMemberRow_(memberId) {
  if (!memberId) return 'missing-args';
  var sh = getMembersSheet_();
  var info = membersIndex_(sh);
  var idCol = info.idx['MemberID'];
  for (var i = 0; i < info.rows.length; i++) {
    if (String(info.rows[i][idCol] || '').trim() === memberId) {
      sh.deleteRow(i + 2);
      return 'deleted';
    }
  }
  return 'not-found';
}

function extendMember_(memberId, days) {
  if (!memberId || !days) return 'missing-args';
  var sh = getMembersSheet_();
  var info = membersIndex_(sh);
  var idCol = info.idx['MemberID'], expCol = info.idx['ExpiryDate'];
  for (var i = 0; i < info.rows.length; i++) {
    if (String(info.rows[i][idCol] || '').trim() === memberId) {
      var current = parseDate_(info.rows[i][expCol]) || new Date();
      var d = new Date(current.getTime() + days * 24 * 60 * 60 * 1000);
      d.setHours(23, 59, 59, 0);
      sh.getRange(i + 2, expCol + 1).setValue(Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss'));
      return 'extended';
    }
  }
  return 'not-found';
}

function reassignSeat_(memberId, seat, shift) {
  if (!memberId) return 'missing-args';
  var sh = getMembersSheet_();
  var info = membersIndex_(sh);
  var idCol = info.idx['MemberID'];
  for (var i = 0; i < info.rows.length; i++) {
    if (String(info.rows[i][idCol] || '').trim() === memberId) {
      var current = info.rows[i];
      var error = seatAssignmentError_(seat || current[info.idx.Seat], shift || current[info.idx.Shift], info, memberId, !holdsSeat_(current[info.idx.Status]));
      if (error) return { error: error };
      if (seat)  sh.getRange(i + 2, info.idx['Seat'] + 1).setValue(seat);
      if (shift) sh.getRange(i + 2, info.idx['Shift'] + 1).setValue(shift);
      return 'reassigned';
    }
  }
  return 'not-found';
}

function lockPlan_(planName, locked) {
  if (!planName) return 'missing-planName';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Products') || ss.getSheetByName('Menu');
  if (!sh) return 'no-products-sheet';
  var vals = sh.getDataRange().getValues();
  var hdr = vals[0].map(function(h){ return String(h||'').trim().toLowerCase().replace(/\s+/g,''); });
  var ni = hdr.indexOf('name');
  if (ni < 0) return 'no-name-column';
  var li = hdr.indexOf('locked');
  if (li < 0) {
    var lastCol = sh.getLastColumn() + 1;
    sh.getRange(1, lastCol).setValue('Locked');
    li = lastCol - 1;
  }
  var val = (locked === 'yes' || locked === 'true' || locked === '1') ? 'yes' : 'no';
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][ni]||'').trim().toLowerCase() === String(planName).trim().toLowerCase()) {
      sh.getRange(i + 1, li + 1).setValue(val);
      return val === 'yes' ? 'locked' : 'unlocked';
    }
  }
  return 'plan-not-found';
}

function updateConfig_(key, value, allowFloor1Lock) {
  if (!key) return 'missing-key';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Config');
  if (!sh) {
    sh = ss.insertSheet('Config');
    sh.getRange(1, 1, 1, 2).setValues([['Key', 'Value']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  var vals = sh.getDataRange().getValues();
  var norm = function(s){ return String(s||'').toLowerCase().replace(/\s+/g,''); };
  var target = norm(key);
  if (target === 'floor1locked' && !allowFloor1Lock) return { error: 'Use the Floor 1 lock control in Settings.' };
  var configRows = vals.slice(1);
  function settingAfterChange(name) {
    if (target === name) return String(value);
    var row = configRows.find(function(row) { return norm(row[0]) === name; });
    return row ? String(row[1] || '') : '';
  }
  if (['floor1locked', 'floors', 'slug'].indexOf(target) >= 0 && settingAfterChange('floor1locked') === '1') {
    var slug = settingAfterChange('slug');
    var anotherOpen = configuredFloorEntries_(settingAfterChange('floors')).some(function(entry) {
      return !floorEntryLocked_(parseInt(entry[0], 10), entry, slug);
    });
    if (!anotherOpen) return { error: 'Keep at least one floor open for booking. Open another floor first.' };
  }
  if (target === 'floors') {
    var oldFloors = configRows.find(function(row) { return norm(row[0]) === 'floors'; });
    var floorError = validateFloorConfigChange_(oldFloors ? oldFloors[1] : '', value);
    if (floorError) return { error: floorError };
  }
  for (var i = 1; i < vals.length; i++) {
    if (norm(vals[i][0]) === target) {
      sh.getRange(i + 1, 2).setValue(value);
      return 'updated';
    }
  }
  sh.appendRow([key, value]);
  return 'inserted';
}

// ─── Floor moves ───────────────────────────────────────────────

var FLOOR_MOVE_LOG = 'Floor_Migrations';
var FLOOR_MOVE_HEADERS = ['Migration ID', 'Moved at', 'Member ID', 'Previous seat', 'New seat', 'Shift', 'Membership status'];

function seatKey_(value) { return String(value == null ? '' : value).trim().toUpperCase(); }
function seatShiftKey_(value) { return /^S[1-4]$/.test(seatKey_(value)) ? seatKey_(value) : 'FULL'; }
function seatFloorNumber_(seat) {
  var match = seatKey_(seat).match(/^F(\d+)_\d+$/);
  return match ? Number(match[1]) : 1;
}
function holdsSeat_(status) { return /^(ACTIVE|PENDING)$/.test(seatKey_(status)); }
function configuredFloorEntries_(value) {
  var seen = new Set();
  return String(value || '').split('|').map(function(row) { return row.split('~'); }).filter(function(entry) {
    var floor = parseInt(entry[0], 10);
    if (!(floor >= 2) || seen.has(floor)) return false;
    seen.add(floor);
    return true;
  });
}
function floorEntryLocked_(floor, entry, slug) {
  return entry && entry[3] ? entry[3] === '1' : floor === 2 && /^study-point(?:-library)?$/i.test(String(slug).trim());
}

function seatAssignmentError_(seat, shift, info, excludeId, inactive) {
  var key = seatKey_(seat);
  if (!key) return '';
  if (isLockedFloorSeat_(key)) return 'This floor is locked. Choose a seat on an open floor.';
  if (inactive) return '';
  var targetShift = seatShiftKey_(shift);
  var idx = info.idx;
  var taken = info.rows.some(function(row) {
    return String(row[idx.MemberID] || '').trim() !== excludeId && holdsSeat_(row[idx.Status]) &&
      seatKey_(row[idx.Seat]) === key &&
      (targetShift === 'FULL' || seatShiftKey_(row[idx.Shift]) === 'FULL' || seatShiftKey_(row[idx.Shift]) === targetShift);
  });
  return taken ? 'This seat is already held for that shift. Choose another seat.' : '';
}

function reactivationSeatError_(row, idx, status, info) {
  if (!holdsSeat_(status) || holdsSeat_(row[idx.Status])) return '';
  return seatAssignmentError_(row[idx.Seat], row[idx.Shift], info || membersIndex_(getMembersSheet_()), String(row[idx.MemberID] || '').trim());
}

function validateFloorConfigChange_(previous, next) {
  var before = configuredFloorEntries_(previous);
  var after = configuredFloorEntries_(next);
  var slug = getCfg_('Slug', '');
  var defaultSeats = Math.max(1, parseInt(getCfg_('DefaultFloorSeats', '60'), 10) || 60);
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Members');
  if (!sheet) return '';
  var info = membersIndex_(sheet), idx = info.idx;
  var affected = info.rows.some(function(row) {
    if (!holdsSeat_(row[idx.Status])) return false;
    var seat = seatKey_(row[idx.Seat]), floor = seatFloorNumber_(seat);
    if (floor < 2) return false;
    var oldEntry = before.find(function(entry) { return parseInt(entry[0], 10) === floor; });
    var newEntry = after.find(function(entry) { return parseInt(entry[0], 10) === floor; });
    if (!newEntry) return !!oldEntry;
    if (floorEntryLocked_(floor, newEntry, slug) && !floorEntryLocked_(floor, oldEntry, slug)) return true;
    var ordinal = Number(seat.split('_')[1]);
    var newCapacity = parseInt(newEntry[2], 10) || defaultSeats;
    var oldCapacity = oldEntry ? parseInt(oldEntry[2], 10) || defaultSeats : 0;
    return ordinal > newCapacity && newCapacity < oldCapacity;
  });
  return affected ? 'A floor change would affect seats currently held by members. Review the floor settings.' : '';
}

function setFloor1Lock_(locked) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Members');
  if (locked && sh) {
    var info = membersIndex_(sh);
    if (info.idx.Seat == null || info.idx.Status == null) return { error: 'The Members sheet needs Seat and Status columns.' };
    var occupied = info.rows.some(function(row) {
      var seat = row[info.idx.Seat];
      return holdsSeat_(row[info.idx.Status]) && seatKey_(seat) && seatFloorNumber_(seat) === 1;
    });
    if (occupied) return { error: 'Floor 1 still has seat assignments. Use Move to Floor 2 to move them and lock the floor.' };
  }
  var result = updateConfig_('Floor1Locked', locked ? '1' : '0', true);
  return result.error ? result : { ok: true };
}

function buildFloorMovePlan_(info, sourceFloor, destination, blocked, keepSeatFree) {
  var idx = info.idx;
  if (['MemberID', 'Seat', 'Shift', 'Status'].some(function(key) { return idx[key] == null; })) {
    return { error: 'The Members sheet needs MemberID, Seat, Shift and Status columns.' };
  }
  var held = new Map(), blocks = new Map(), source = [], memberCounts = new Map();
  var seats = Array.from({ length: destination.capacity }, function(_, i) { return destination.prefix + (i + 1); });
  var configured = new Map(seats.map(function(seat) { return [seatKey_(seat), seat]; }));
  if (seats.some(function(seat) { return seatFloorNumber_(seat) !== destination.number; })) {
    return { error: 'Review the seat prefix for ' + destination.name + ' before moving members.' };
  }
  String(blocked || '').split(',').forEach(function(part) {
    var match = seatKey_(part.split(':')[0]).match(/^(.+?)(?:-(S[1-4]|FULL))?$/);
    if (!match || !configured.has(match[1])) return;
    var shifts = blocks.get(match[1]) || new Set();
    shifts.add(match[2] || 'ALL');
    blocks.set(match[1], shifts);
  });
  info.rows.forEach(function(row, i) {
    var memberId = String(row[idx.MemberID] || '').trim();
    memberCounts.set(memberId, (memberCounts.get(memberId) || 0) + 1);
    var status = String(row[idx.Status] || '').trim();
    var seat = seatKey_(row[idx.Seat]);
    if (!holdsSeat_(status) || !seat) return;
    var shift = String(row[idx.Shift] || '');
    var slot = seatShiftKey_(shift);
    var floor = seatFloorNumber_(seat);
    if (floor === sourceFloor.number) {
      var ordinal = seat.match(/(\d+)$/);
      source.push({ rowIndex: i + 1, memberId: memberId, name: String(row[idx.Name] || ''), from: String(row[idx.Seat]),
        preferred: ordinal ? seatKey_(destination.prefix + Number(ordinal[1])) : '', shift: shift, slot: slot, status: status });
    } else if (floor === destination.number) {
      var slots = held.get(seat) || new Set();
      slots.add(slot);
      held.set(seat, slots);
    }
  });
  if (source.some(function(move) { return !move.memberId || memberCounts.get(move.memberId) !== 1; })) {
    return { error: 'Each ' + sourceFloor.name + ' assignment needs a unique Member ID. Check the Members sheet before moving.' };
  }
  if (Array.from(held.keys()).some(function(seat) { return !configured.has(seat); })) {
    return { error: destination.name + ' has assignments outside its configured seats. Review its seat numbering and capacity before moving.' };
  }
  function allocate(skipSeat) {
    var used = new Map(held);
    var moves = source.map(function(move) { return Object.assign({}, move); });
    var candidates = Array.from(configured.keys()).filter(function(seat) { return seat !== skipSeat; });
    function canUse(seat, slot) {
      if (!configured.has(seat) || seat === skipSeat) return false;
      var occupied = used.get(seat), unavailable = blocks.get(seat);
      if (slot === 'FULL') return !occupied && !unavailable;
      return !(occupied && (occupied.has('FULL') || occupied.has(slot))) &&
        !(unavailable && (unavailable.has('ALL') || unavailable.has(slot)));
    }
    var timedPreferences = new Map();
    moves.forEach(function(move) {
      if (move.slot !== 'FULL' && canUse(move.preferred, move.slot)) {
        timedPreferences.set(move.preferred, (timedPreferences.get(move.preferred) || 0) + 1);
      }
    });
    var fullDayFallbacks = candidates.slice().sort(function(a, b) { return (timedPreferences.get(a) || 0) - (timedPreferences.get(b) || 0); });
    function assign(move, seat) {
      move.to = configured.get(seat);
      var slots = new Set(used.get(seat));
      slots.add(move.slot);
      used.set(seat, slots);
    }
    // Full-day assignments need a whole seat. Place them before assigning timed shifts.
    [true, false].forEach(function(fullDay) {
      var group = moves.filter(function(move) { return (move.slot === 'FULL') === fullDay; });
      group.forEach(function(move) {
        if (canUse(move.preferred, move.slot)) assign(move, move.preferred);
      });
      group.forEach(function(move) {
        if (move.to) return;
        var seat = (fullDay ? fullDayFallbacks : candidates).find(function(candidate) { return canUse(candidate, move.slot); });
        if (seat) assign(move, seat);
      });
    });
    return { moves: moves, occupiedAfter: used.size, missing: moves.filter(function(move) { return !move.to; }).length };
  }
  var plan = allocate();
  if (plan.missing) return { error: destination.name + ' needs compatible seats for ' + plan.missing + ' more ' +
    (plan.missing === 1 ? 'assignment.' : 'assignments.') + ' Review its capacity, reservations and shifts.' };
  if (keepSeatFree && plan.occupiedAfter >= destination.capacity) {
    // A split-shift move can sometimes leave a seat unassigned by sharing a different seat.
    var spare = Array.from(configured.keys()).reverse().some(function(seat) {
      if (held.has(seat)) return false;
      var alternative = allocate(seat);
      if (alternative.missing) return false;
      plan = alternative;
      return true;
    });
    if (!spare) return { error: destination.name + ' cannot keep an unassigned seat after the move. Occupancy must stay below its ' +
      destination.capacity + '-seat capacity.' };
  }
  return { moves: plan.moves, occupiedBefore: held.size, occupiedAfter: plan.occupiedAfter };
}

function floorMove_(p, apply) {
  var legacy = p.sourceFloor == null;
  var start = legacy ? '1' : String(p.sourceFloor);
  if (start !== '1' && start !== '2') return { error: 'Choose Floor 1 or Floor 2 as the source.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var audit = ss.getSheetByName(FLOOR_MOVE_LOG);
  if (apply && !/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(p.planId || '')) return { error: 'Preview the move before confirming it.' };
  if (apply && audit && audit.getLastRow() > 1) {
    var logged = audit.getRange(2, 1, audit.getLastRow() - 1, FLOOR_MOVE_HEADERS.length).getValues().filter(function(row) { return row[0] === p.planId; });
    if (logged.length) return { ok: true, moved: logged.filter(function(row) { return !!row[2]; }).length };
  }

  var settings = ss.getSheetByName('Config');
  if (!settings) return { error: 'The library needs a Config sheet.' };
  var settingRows = settings.getDataRange().getValues();
  var positions = Object.create(null);
  var duplicates = new Set();
  settingRows.slice(1).forEach(function(row, i) {
    var key = String(row[0] || '').toLowerCase().replace(/\s+/g, '');
    if (key in positions) duplicates.add(key);
    else positions[key] = i + 1;
  });
  if (duplicates.has('floors') || duplicates.has('floor1locked')) return { error: 'Remove duplicate Floors or Floor1Locked keys from Config before moving members.' };
  function setting(key) { return String(positions[key] == null ? '' : settingRows[positions[key]][1] || ''); }
  var floors = setting('floors');
  var entries = floors.split('|');
  var second = entries.map(function(row, i) { return parseInt(row.split('~')[0], 10) === 2 ? i : -1; }).filter(function(i) { return i >= 0; });
  if (second.length !== 1) return { error: 'Configure exactly one Floor 2 in Settings before moving members.' };
  var entry = entries[second[0]].split('~');
  var configuredCapacity = parseInt(entry[2], 10);
  var firstFloor = { number: 1, name: setting('floor1name') || 'Floor 1', locked: setting('floor1locked') === '1',
    capacity: Math.max(0, parseInt(setting('seatcapacity'), 10) || 40), prefix: setting('seatprefix') || 'S' };
  var secondFloor = { number: 2, name: (entry[1] || '').trim() || 'Floor 2', locked: floorEntryLocked_(2, entry, setting('slug')),
    capacity: configuredCapacity > 0 ? configuredCapacity : Math.max(1, parseInt(setting('defaultfloorseats'), 10) || 60), prefix: 'F2_' };
  var source = start === '1' ? firstFloor : secondFloor;
  var destination = start === '1' ? secondFloor : firstFloor;
  if (destination.capacity < 1) return { error: 'Configure seats on ' + destination.name + ' before moving members.' };
  var members = ss.getSheetByName('Members');
  var info = members ? membersIndex_(members) : { idx: { MemberID: 0, Seat: 1, Shift: 2, Status: 3 }, rows: [] };
  var plan = buildFloorMovePlan_(info, source, destination, setting('blockedseats'), !legacy);
  if (plan.error) return apply ? { error: 'The floor assignments or settings have changed. Preview the move again. ' + plan.error } : plan;
  if (source.locked && !plan.moves.length && !destination.locked) {
    return { error: source.name + ' is already locked and ' + destination.name + ' is open.' };
  }
  var nonce = apply ? p.planId.split('.')[0] : Utilities.getUuid().replace(/-/g, '');
  var planId = nonce + '.' + sha256Hex_(JSON.stringify([nonce, legacy, source, destination, floors, positions.floor1locked, setting('blockedseats'), plan]));
  if (!apply) return { ok: true, planId: planId, sourceFloor: source.number, source: source.name, destination: destination.name,
    destinationCapacity: destination.capacity, occupiedBefore: plan.occupiedBefore, occupiedAfter: plan.occupiedAfter, moves: plan.moves };
  if (p.planId !== planId) return { error: 'The floor assignments or settings have changed. Preview the move again.' };
  if (typeof Sheets === 'undefined') return { error: 'Enable the Google Sheets advanced service in Apps Script before moving members.' };

  var moves = plan.moves;
  if (moves.length) {
    var formulas = members.getRange(2, info.idx.Seat + 1, info.rows.length, 1).getFormulas();
    if (moves.some(function(move) { return !!formulas[move.rowIndex - 1][0]; })) {
      return { error: 'Some ' + source.name + ' seat assignments are formulas. Review those seat cells before moving.' };
    }
  }
  var configId = settings.getSheetId();
  var floorRow = positions.floors, lockRow = positions.floor1locked;
  if (settings.getRange(floorRow + 1, 2).getFormula() || (lockRow != null && settings.getRange(lockRow + 1, 2).getFormula())) {
    return { error: 'A floor setting is a formula. Review it in the Config sheet before moving.' };
  }
  var auditId = audit ? audit.getSheetId() : 1;
  var requests = [];
  if (audit) {
    var headers = audit.getRange(1, 1, 1, FLOOR_MOVE_HEADERS.length).getValues()[0];
    if (headers.join('\t') !== FLOOR_MOVE_HEADERS.join('\t')) return { error: 'The Floor_Migrations sheet has unexpected headers.' };
  } else {
    var ids = new Set(ss.getSheets().map(function(sheet) { return sheet.getSheetId(); }));
    while (ids.has(auditId)) auditId++;
    requests.push({ addSheet: { properties: { sheetId: auditId, title: FLOOR_MOVE_LOG, gridProperties: { frozenRowCount: 1 } } } });
  }
  var movedAt = new Date().toISOString();
  var logRows = moves.map(function(move) { return [planId, movedAt, move.memberId, move.from, move.to, move.shift, move.status]; });
  if (!logRows.length) logRows.push([planId, movedAt, '', '', '', '', '']);
  if (!audit) logRows.unshift(FLOOR_MOVE_HEADERS);
  requests.push(appendFloorRows_(auditId, logRows));
  moves.forEach(function(move) {
    requests.push(writeFloorCell_(members.getSheetId(), move.rowIndex, info.idx.Seat, move.to));
  });
  entry[3] = start === '1' ? '0' : '1';
  entries[second[0]] = entry.map(function(value) { return value == null ? '' : value; }).join('~');
  requests.push(writeFloorCell_(configId, floorRow, 1, entries.join('|')));
  var firstLocked = start === '1' ? '1' : '0';
  requests.push(lockRow == null ? appendFloorRows_(configId, [['Floor1Locked', firstLocked]]) : writeFloorCell_(configId, lockRow, 1, firstLocked));

  try {
    Sheets.Spreadsheets.batchUpdate({ requests: requests }, ss.getId());
  } catch (error) {
    console.error('Floor migration batch failed', error);
    return { error: 'Could not confirm the move. Check that the Google Sheets service is enabled, then retry this preview to verify the result.' };
  }
  return { ok: true, moved: moves.length };
}

function floorCellRow_(values) {
  return { values: values.map(function(value) { return { userEnteredValue: { stringValue: value } }; }) };
}
function appendFloorRows_(sheetId, rows) {
  return { appendCells: { sheetId: sheetId, rows: rows.map(floorCellRow_), fields: 'userEnteredValue' } };
}
function writeFloorCell_(sheetId, row, column, value) {
  return { updateCells: { start: { sheetId: sheetId, rowIndex: row, columnIndex: column }, rows: [floorCellRow_([value])], fields: 'userEnteredValue' } };
}

// ─── Archive ───────────────────────────────────────────────────

function archiveOldMembers_() {
  var cutoffDays = parseInt(getCfg_('ArchiveAfterDays', '365'), 10) || 365;
  var cutoff = Date.now() - cutoffDays * 24 * 60 * 60 * 1000;
  var graceDays = 7; // auto-archive Active members expired >7 days (didn't renew)
  var graceCutoff = Date.now() - graceDays * 24 * 60 * 60 * 1000;
  var src = getMembersSheet_(), dst = getArchiveSheet_();
  var info = membersIndex_(src);
  var expCol = info.idx['ExpiryDate'], statusCol = info.idx['Status'];
  var toMove = [], toMoveRowNums = [], reasons = [];
  var now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  for (var i = 0; i < info.rows.length; i++) {
    var row = info.rows[i];
    var status = String(row[statusCol] || '').trim();
    var exp = parseDate_(row[expCol]);
    var reason = '';
    if ((status === 'Deleted' || status === 'Expired') && exp && exp.getTime() < cutoff) {
      reason = status === 'Deleted' ? 'Deleted' : 'Expired';
    } else if (status === 'Active' && exp && exp.getTime() < graceCutoff) {
      reason = 'Expired'; // Active but not renewed within grace period
    }
    if (reason) {
      var archiveRow = row.slice();
      while (archiveRow.length < MEMBERS_HEADERS.length) archiveRow.push('');
      archiveRow.push(reason);
      archiveRow.push(now);
      toMove.push(archiveRow);
      toMoveRowNums.push(i + 2);
    }
  }
  if (toMove.length) {
    toMove.forEach(function(archiveRow) {
      dst.appendRow(archiveRow);
    });
    toMoveRowNums.sort(function(a,b){ return b - a; });
    toMoveRowNums.forEach(function(n){ src.deleteRow(n); });
  }
  return { archived: toMove.length };
}

// ─── Reminders (the 24h-before-expiry job) ────────────────────

function dailyExpiryReminders() {
  if (String(getCfg_('ReminderEnabled', 'yes')).toLowerCase() !== 'yes') {
    return { skipped: 'ReminderEnabled=no' };
  }
  var channel = String(getCfg_('ReminderChannel', 'both')).toLowerCase();
  var hoursBefore = parseInt(getCfg_('ReminderHoursBefore', '24'), 10) || 24;
  var smsTpl = getCfg_('SMSTemplate', 'Hi {name}, your {plan} expires on {expiry}.');
  var waTpl  = getCfg_('WhatsAppTemplate',
    '📚 *Library Fee Reminder*\n' +
    '*{shop}*\n\n' +
    'Dear *{name}*,\n\n' +
    'This is a reminder to please pay your library fee within *2 days* from your joining date so that your library membership can continue. ' +
    'If we do not receive the fee in this time, we may have to offer your seat to another student.\n\n' +
    'प्रिय *{name}*, कृपया जॉइनिंग डेट से *2 दिन* के अंदर लाइब्रेरी फीस जमा कर दें, ताकि आपकी सदस्यता जारी रहे। ' +
    'अगर फीस समय पर नहीं मिलती, तो हमें आपकी सीट किसी दूसरे विद्यार्थी को देनी पड़ सकती है।\n\n' +
    '📋 Plan: {plan}\n🪑 Seat: {seat}\n⏰ Expires: {expiry}\n\n' +
    'धन्यवाद,\n{shop}'
  );
  var emailSubTpl = getCfg_('EmailSubject', 'Library Fee Reminder — {shop}');
  var emailBodyTpl = getCfg_('EmailTemplate', 'Dear {name},\n\nYour {plan} membership at {shop} is expiring on {expiry}.\n\nSeat: {seat}\n\nPlease pay the renewal amount at the earliest to continue your seat without interruption.\n\nRenew: {renewLink}\n\nThank you,\n{shop} Team');
  var shop = getCfg_('ShopName', 'Library');
  var renewLink = getCfg_('RenewLink', '');
  var reviewLink = getCfg_('GoogleReviewLink', '');

  var sh = getMembersSheet_();
  var info = membersIndex_(sh);

  var lo = Date.now() + (hoursBefore - 1) * 60 * 60 * 1000;
  var hi = Date.now() + (hoursBefore + 23) * 60 * 60 * 1000;
  var results = { window: [hoursBefore - 1, hoursBefore + 23], smsSent: 0, smsErrors: 0, emailSent: 0, emailErrors: 0, waLinks: [], skipped: 0 };

  for (var i = 0; i < info.rows.length; i++) {
    var row = info.rows[i];
    // Only nudge Active members — Pending/Rejected/Deleted/Expired get no reminders.
    if (String(row[info.idx['Status']]||'').trim() !== 'Active') { results.skipped++; continue; }
    var exp = parseDate_(row[info.idx['ExpiryDate']]);
    if (!exp) { results.skipped++; continue; }
    var t = exp.getTime();
    if (t < lo || t > hi) continue;

    // Don't double-send same day.
    var last = String(row[info.idx['LastReminderSent']] || '').trim();
    var today = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
    if (last && last.indexOf(today) === 0) continue;

    var subs = {
      name: row[info.idx['Name']] || '',
      plan: row[info.idx['Plan']] || '',
      expiry: Utilities.formatDate(exp, 'Asia/Kolkata', 'dd MMM yyyy'),
      seat: row[info.idx['Seat']] || '—',
      shop: shop,
      renewLink: renewLink,
      reviewLink: reviewLink
    };
    var phone = String(row[info.idx['Phone']] || '').replace(/\D/g,'');
    var email = String(row[info.idx['Email']] || '').trim();

    var useEmail = channel === 'email' || channel === 'both' || channel === 'all';
    var useSms   = channel === 'sms'   || channel === 'both' || channel === 'all';
    var useWa    = channel === 'whatsapp' || channel === 'both' || channel === 'all';

    if (useSms && phone) {
      try {
        sendFast2SMS_(phone, applyTpl_(smsTpl, subs));
        results.smsSent++;
      } catch (e) {
        results.smsErrors++;
      }
    }
    if (useEmail && email) {
      try {
        var emailSubs = {
          name: subs.name, plan: subs.plan, expiry: subs.expiry,
          seat: subs.seat, shop: subs.shop, renewLink: subs.renewLink, amount: ''
        };
        var plainTxt =
          'Dear ' + subs.name + ',\n\n' +
          'This is a reminder to please pay your library fee within 2 days from your joining date so that your library membership can continue. ' +
          'If we do not receive the fee in this time, we may have to offer your seat to another student.\n\n' +
          'Plan: ' + subs.plan + '\nSeat: ' + subs.seat + '\nExpires: ' + subs.expiry + '\n\n' +
          'Regards,\n' + shop;
        sendEmail_(email, applyTpl_(emailSubTpl, emailSubs), plainTxt, shop, buildFeeReminderHtml_(emailSubs));
        results.emailSent++;
      } catch (e) {
        results.emailErrors++;
      }
    }
    if (useWa && phone) {
      // We don't fire WhatsApp from server — collect deep links so the shopkeeper
      // can tap them from the dashboard. Sent back in the response.
      results.waLinks.push({
        memberId: row[info.idx['MemberID']],
        name: subs.name,
        phone: phone,
        url: waLink_(phone, applyTpl_(waTpl, subs) + (reviewLink ? '\n\n⭐ Enjoying ' + shop + '? Leave us a review:\n' + reviewLink : ''))
      });
    }
    sh.getRange(i + 2, info.idx['LastReminderSent'] + 1).setValue(today + ' ' + new Date().toISOString().slice(11,16));
  }
  return results;
}

function applyTpl_(tpl, subs) {
  var out = String(tpl || '');
  Object.keys(subs).forEach(function(k){
    out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(subs[k]));
  });
  return out;
}

function waLink_(phone, msg) {
  var ph = String(phone || '').replace(/\D/g,'');
  if (ph.length === 10) ph = '91' + ph;
  return 'https://wa.me/' + ph + '?text=' + encodeURIComponent(msg);
}

// ─── Fast2SMS (Quick SMS, free-tier-friendly) ────────────────

function sendFast2SMS_(phone, message) {
  var key = getCfg_('SMSApiKey', '');
  if (!key || /YOUR_FAST2SMS_API_KEY/.test(key)) {
    throw new Error('SMSApiKey not configured');
  }
  var route = getCfg_('SMSRoute', 'q');
  var sender = getCfg_('SMSSenderId', 'FSTSMS');
  var ph = String(phone).replace(/\D/g,'');
  if (ph.length === 12 && ph.indexOf('91') === 0) ph = ph.substring(2);
  if (ph.length !== 10) throw new Error('Bad phone: ' + phone);

  var url = 'https://www.fast2sms.com/dev/bulkV2?' +
            'authorization=' + encodeURIComponent(key) +
            '&route=' + encodeURIComponent(route) +
            '&sender_id=' + encodeURIComponent(sender) +
            '&message=' + encodeURIComponent(message) +
            '&language=english' +
            '&flash=0' +
            '&numbers=' + encodeURIComponent(ph);

  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  var code = resp.getResponseCode(), body = resp.getContentText();
  if (code < 200 || code >= 300) throw new Error('Fast2SMS HTTP ' + code + ': ' + body);
  try {
    var j = JSON.parse(body);
    if (j.return === false || j.return === 'false') throw new Error('Fast2SMS error: ' + body);
  } catch (e) { /* tolerate non-JSON OK responses */ }
  return body;
}

function sendTestSms_(phone, message) {
  var to = (phone || getCfg_('ShopkeeperPhone', '')).replace(/\D/g,'');
  var msg = message || ('StorePro test · ' + new Date().toLocaleString('en-IN'));
  if (!to) return { ok: false, error: 'No ShopkeeperPhone configured and no phone provided' };
  try {
    var body = sendFast2SMS_(to, msg);
    return { ok: true, body: body, to: to, message: msg };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e), to: to, message: msg };
  }
}

// ─── Email (via Apps Script MailApp — 100/day free) ──────────

function sendEmail_(to, subject, body, shopName, htmlBody) {
  if (!to || to.indexOf('@') < 1) throw new Error('Invalid email: ' + to);
  var opts = {
    to: to,
    subject: subject,
    body: body,
    name: shopName || getCfg_('ShopName', 'Library')
  };
  if (htmlBody) opts.htmlBody = htmlBody;
  MailApp.sendEmail(opts);
}

function sendTestEmail_(email, message) {
  var to = email || getCfg_('ShopkeeperEmail', '');
  if (!to) return { ok: false, error: 'No email provided and no ShopkeeperEmail configured' };
  var shop = getCfg_('ShopName', 'Library');
  var msg = message || ('StorePro test from ' + shop + ' · ' + new Date().toLocaleString('en-IN'));
  try {
    sendEmail_(to, 'Test from ' + shop, msg, shop);
    return { ok: true, to: to };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e), to: to };
  }
}

function getMemberRow_(memberId) {
  if (!memberId) return null;
  var sh = getMembersSheet_();
  var info = membersIndex_(sh);
  var idCol = info.idx['MemberID'];
  for (var i = 0; i < info.rows.length; i++) {
    if (String(info.rows[i][idCol] || '').trim() === memberId) return { row: info.rows[i], idx: info.idx };
  }
  return null;
}

function getMemberSubs_(memberId) {
  var found = getMemberRow_(memberId);
  if (!found) return null;
  var row = found.row, idx = found.idx;
  var email = String(row[idx['Email']] || '').trim();
  if (!email || email.indexOf('@') < 1) return null;
  var shop = getCfg_('ShopName', 'Library');
  var exp = parseDate_(row[idx['ExpiryDate']]);
  return {
    email: email,
    name: row[idx['Name']] || '',
    plan: row[idx['Plan']] || '',
    expiry: exp ? Utilities.formatDate(exp, 'Asia/Kolkata', 'dd MMM yyyy') : '—',
    seat: row[idx['Seat']] || '—',
    shop: shop,
    renewLink: getCfg_('RenewLink', ''),
    reviewLink: getCfg_('GoogleReviewLink', '')
  };
}

function sendFeeReminderEmail_(memberId) {
  var s = getMemberSubs_(memberId);
  if (!s) return { ok: false, error: !memberId ? 'No memberId' : 'Member not found or has no email' };
  var subTpl = getCfg_('EmailSubject', 'Library Fee Reminder — {shop}');
  var plainBody =
    'Dear ' + s.name + ',\n\n' +
    'This is a reminder to please pay your library fee within 2 days from your joining date so that your library membership can continue. If we do not receive the fee in this time, we may have to offer your seat to another student.\n\n' +
    'Plan  : ' + s.plan + '\nSeat  : ' + s.seat + '\nExpiry: ' + s.expiry + '\n\n' +
    'Regards / धन्यवाद,\n' + s.shop +
    (s.reviewLink ? '\n\n⭐ Enjoying ' + s.shop + '? Leave us a Google Review:\n' + s.reviewLink : '');
  try {
    sendEmail_(s.email, applyTpl_(subTpl, s), plainBody, s.shop, buildFeeReminderHtml_(s));
    return { ok: true, to: s.email, name: s.name };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e), to: s.email };
  }
}

function sendRenewalEmail_(memberId, customMsg) {
  var s = getMemberSubs_(memberId);
  if (!s) return { ok: false, error: !memberId ? 'No memberId' : 'Member not found or has no email' };
  var subTpl = getCfg_('RenewalEmailSubject', 'Time to renew your seat at {shop} 🎓');
  var plainBody =
    'Hi ' + s.name + ',\n\n' +
    'Your ' + s.plan + ' membership at ' + s.shop + ' is expiring on ' + s.expiry + '.\n\n' +
    'Renew now to keep your seat ' + (s.seat !== '—' ? '(Seat ' + s.seat + ')' : '') + ' and stay on track with your studies!\n\n' +
    (s.renewLink ? 'Renew here: ' + s.renewLink + '\n' : '') +
    '\nSee you soon,\n' + s.shop + ' Team' +
    (s.reviewLink ? '\n\n⭐ Enjoying ' + s.shop + '? Leave us a Google Review:\n' + s.reviewLink : '');
  try {
    sendEmail_(s.email, applyTpl_(subTpl, s), plainBody, s.shop, buildRenewalEmailHtml_(s));
    return { ok: true, to: s.email, name: s.name };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e), to: s.email };
  }
}

function planPrice_(planName) {
  if (!planName) return 0;
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('Products') || ss.getSheetByName('Menu');
    if (!sh) return 0;
    var vals = sh.getDataRange().getValues();
    var hdr = vals[0].map(function(h){ return String(h||'').toLowerCase().replace(/\s+/g,''); });
    var ni = hdr.indexOf('name'), pi = hdr.indexOf('price');
    if (ni < 0 || pi < 0) return 0;
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][ni]||'').trim().toLowerCase() === String(planName).trim().toLowerCase()) {
        var v = parseFloat(vals[i][pi]);
        return isNaN(v) ? 0 : v;
      }
    }
  } catch (e) {}
  return 0;
}

function buildFeeReminderHtml_(subs) {
  var waGroupLink = getCfg_('WhatsAppGroupLink', '');
  var waSection = waGroupLink
    ? '<table width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr><td align="center">'+
        '<a href="'+waGroupLink+'" style="display:inline-flex;align-items:center;gap:8px;padding:12px 22px;background:#25d366;color:#fff;text-decoration:none;border-radius:10px;font-weight:600;font-size:13px">'+
          '&#x1F4AC; Join our WhatsApp Group</a></td></tr></table>'
    : '';

  return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<style>body{margin:0;padding:0;background:#fafaf9;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif}'+
    'a{color:inherit}</style></head>'+
    '<body>'+
    '<div style="max-width:520px;margin:28px auto;padding:0 14px">'+
      '<div style="background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.06),0 4px 16px rgba(0,0,0,.06)">'+

        '<div style="background:linear-gradient(135deg,#b45309 0%,#d97706 100%);padding:28px 28px 24px;position:relative;overflow:hidden">'+
          '<div style="position:absolute;right:-20px;top:-20px;width:120px;height:120px;border-radius:50%;background:rgba(255,255,255,.07)"></div>'+
          '<div style="position:relative">'+
            '<div style="display:inline-flex;align-items:center;gap:10px;background:rgba(255,255,255,.15);border-radius:10px;padding:8px 14px;margin-bottom:14px">'+
              '<span style="font-size:18px">&#x26A0;&#xFE0F;</span>'+
              '<span style="font-size:12px;font-weight:700;color:#fff;letter-spacing:.06em;text-transform:uppercase">Fee Reminder</span>'+
            '</div>'+
            '<div style="font-size:22px;font-weight:800;color:#fff;line-height:1.2;margin-bottom:4px">Pay within 2 days</div>'+
            '<div style="font-size:13px;color:rgba(255,255,255,.8)">to keep your seat at '+subs.shop+'</div>'+
          '</div>'+
        '</div>'+

        '<div style="padding:26px 28px">'+

          '<p style="margin:0 0 16px;font-size:15px;color:#1c1917">Dear <strong>'+subs.name+'</strong>,</p>'+

          '<p style="margin:0 0 10px;font-size:14.5px;color:#44403c;line-height:1.75">'+
            'Please <strong>pay your library fee within 2 days</strong> from your joining date to continue your membership. '+
            'If the fee is not received in time, we may have to offer your seat to another student.'+
          '</p>'+

          '<div style="background:#fefce8;border-left:3px solid #f59e0b;border-radius:0 8px 8px 0;padding:12px 16px;margin:18px 0">'+
            '<p style="margin:0;font-size:13.5px;color:#78350f;line-height:1.8">'+
              '&#x092A;&#x094D;&#x0930;&#x093F;&#x092F; <strong>'+subs.name+'</strong>, &#x0915;&#x0943;&#x092A;&#x092F;&#x093E; &#x091C;&#x0949;&#x0907;&#x0928;&#x093F;&#x0902;&#x0917; &#x0921;&#x0947;&#x091F; &#x0938;&#x0947; <strong>2 &#x0926;&#x093F;&#x0928; &#x0915;&#x0947; &#x0905;&#x0902;&#x0926;&#x0930;</strong> '+
              '&#x0932;&#x093E;&#x0907;&#x092C;&#x094D;&#x0930;&#x0947;&#x0930;&#x0940; &#x092B;&#x0940;&#x0938; &#x091C;&#x092E;&#x093E; &#x0915;&#x0930;&#x0947;&#x0902;&#x0964; &#x0938;&#x092E;&#x092F; &#x092A;&#x0930; &#x092B;&#x0940;&#x0938; &#x0928; &#x092E;&#x093F;&#x0932;&#x0928;&#x0947; &#x092A;&#x0930; &#x0906;&#x092A;&#x0915;&#x0940; &#x0938;&#x0940;&#x091F; &#x0915;&#x093F;&#x0938;&#x0940; &#x0914;&#x0930; &#x0935;&#x093F;&#x0926;&#x094D;&#x092F;&#x093E;&#x0930;&#x094D;&#x0925;&#x0940; &#x0915;&#x094B; &#x0926;&#x0947;&#x0928;&#x0940; &#x092A;&#x095C; &#x0938;&#x0915;&#x0924;&#x0940; &#x0939;&#x0948;&#x0964;'+
            '</p>'+
          '</div>'+

          '<div style="background:#f5f5f4;border-radius:12px;padding:16px 18px;margin:18px 0">'+
            '<div style="font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#a8a29e;margin-bottom:12px">Membership Details</div>'+
            '<table width="100%" cellpadding="0" cellspacing="0">'+
              '<tr><td style="padding:5px 0;font-size:13px;color:#78716c;width:90px">Plan</td>'+
                  '<td style="padding:5px 0;font-size:13px;font-weight:600;color:#1c1917">'+subs.plan+'</td></tr>'+
              '<tr><td style="padding:5px 0;font-size:13px;color:#78716c">Seat</td>'+
                  '<td style="padding:5px 0;font-size:13px;font-weight:600;color:#1c1917">'+subs.seat+'</td></tr>'+
              '<tr><td style="padding:5px 0;font-size:13px;color:#78716c">Expires</td>'+
                  '<td style="padding:5px 0;font-size:13px;font-weight:700;color:#c2410c">'+subs.expiry+'</td></tr>'+
            '</table>'+
          '</div>'+

          waSection+

          (subs.reviewLink ? buildReviewBlock_(subs.reviewLink) : '')+

          '<p style="margin:22px 0 0;font-size:13.5px;color:#78716c;line-height:1.6">'+
            'Thank you for being part of '+subs.shop+'. We look forward to your continued association.<br>'+
            '<br>Regards / &#x0927;&#x0928;&#x094D;&#x092F;&#x0935;&#x093E;&#x0926;,<br>'+
            '<strong style="color:#1c1917">'+subs.shop+' Team</strong>'+
          '</p>'+

        '</div>'+

        '<div style="padding:14px 28px;background:#f5f5f4;border-top:1px solid #e7e5e4;text-align:center">'+
          '<p style="margin:0;font-size:11px;color:#a8a29e">Sent via <strong>StorePro</strong> &middot; To unsubscribe, contact the library directly</p>'+
        '</div>'+

      '</div>'+
    '</div>'+
    '</body></html>';
}

function buildRenewalEmailHtml_(subs) {
  var waGroupLink = getCfg_('WhatsAppGroupLink', '');
  var waSection = waGroupLink
    ? '<table width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 0"><tr><td align="center">'+
        '<a href="'+waGroupLink+'" style="display:inline-flex;align-items:center;gap:8px;padding:11px 20px;background:#25d366;color:#fff;text-decoration:none;border-radius:10px;font-weight:600;font-size:13px">'+
          '&#x1F4AC; Join our WhatsApp Group</a></td></tr></table>'
    : '';

  return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<style>body{margin:0;padding:0;background:#f0f9ff;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif}</style></head>'+
    '<body>'+
    '<div style="max-width:520px;margin:28px auto;padding:0 14px">'+
      '<div style="background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.06),0 4px 16px rgba(37,99,235,.08)">'+

        '<div style="background:linear-gradient(135deg,#1e3a8a 0%,#2563eb 60%,#3b82f6 100%);padding:28px 28px 24px;position:relative;overflow:hidden;text-align:center">'+
          '<div style="position:absolute;left:-30px;bottom:-30px;width:150px;height:150px;border-radius:50%;background:rgba(255,255,255,.05)"></div>'+
          '<div style="position:absolute;right:-20px;top:-20px;width:100px;height:100px;border-radius:50%;background:rgba(255,255,255,.07)"></div>'+
          '<div style="position:relative">'+
            '<div style="font-size:40px;margin-bottom:10px">&#x1F393;</div>'+
            '<div style="font-size:22px;font-weight:800;color:#fff;line-height:1.2;margin-bottom:4px">Time to Renew!</div>'+
            '<div style="font-size:13px;color:rgba(255,255,255,.75);margin-top:2px">Keep your seat &middot; Stay on track &middot; Achieve your goals</div>'+
          '</div>'+
        '</div>'+

        '<div style="padding:26px 28px">'+

          '<p style="margin:0 0 16px;font-size:15px;color:#0f172a">Hi <strong>'+subs.name+'</strong> &#x1F44B;</p>'+

          '<p style="margin:0 0 18px;font-size:14.5px;color:#334155;line-height:1.75">'+
            'Your <strong>'+subs.plan+'</strong> membership at <strong>'+subs.shop+'</strong> is expiring on '+
            '<strong style="color:#dc2626">'+subs.expiry+'</strong>. '+
            'Don\'t let your hard work go to waste &mdash; renew now and keep that seat yours!'+
          '</p>'+

          '<div style="background:#eff6ff;border-radius:12px;padding:16px 18px;margin:0 0 8px">'+
            '<div style="font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#93c5fd;margin-bottom:12px">Your Membership</div>'+
            '<table width="100%" cellpadding="0" cellspacing="0">'+
              '<tr><td style="padding:5px 0;font-size:13px;color:#64748b;width:90px">&#x1F3AB; Plan</td>'+
                  '<td style="padding:5px 0;font-size:13px;font-weight:600;color:#0f172a">'+subs.plan+'</td></tr>'+
              '<tr><td style="padding:5px 0;font-size:13px;color:#64748b">&#x1FA91; Seat</td>'+
                  '<td style="padding:5px 0;font-size:13px;font-weight:600;color:#0f172a">'+subs.seat+'</td></tr>'+
              '<tr><td style="padding:5px 0;font-size:13px;color:#64748b">&#x23F0; Expires</td>'+
                  '<td style="padding:5px 0;font-size:13px;font-weight:700;color:#dc2626">'+subs.expiry+'</td></tr>'+
            '</table>'+
          '</div>'+

          waSection+

          '<p style="margin:24px 0 0;font-size:13px;color:#94a3b8;line-height:1.6">'+
            'Questions? Just reply to this email or visit us at the library. We\'re rooting for you! &#x1F4DA;'+
          '</p>'+

          (subs.reviewLink ? buildReviewBlock_(subs.reviewLink) : '')+

          '<p style="margin:18px 0 0;font-size:14px;color:#475569">'+
            'Warm regards,<br><strong style="color:#0f172a">'+subs.shop+' Team</strong>'+
          '</p>'+

        '</div>'+

        '<div style="padding:14px 28px;background:#eff6ff;border-top:1px solid #bfdbfe;text-align:center">'+
          '<p style="margin:0;font-size:11px;color:#94a3b8">Sent via <strong>StorePro</strong> &middot; To unsubscribe, contact the library directly</p>'+
        '</div>'+

      '</div>'+
    '</div>'+
    '</body></html>';
}

function buildReviewBlock_(reviewLink) {
  return '<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0">'+
    '<tr><td style="background:#fffbeb;border:1.5px solid #fde68a;border-radius:14px;padding:16px 18px;text-align:center">'+
      '<div style="font-size:16px;margin-bottom:4px">⭐⭐⭐⭐⭐</div>'+
      '<div style="font-size:13px;font-weight:700;color:#92400e;margin-bottom:4px">Enjoying our library? Leave us a review!</div>'+
      '<div style="font-size:12px;color:#78716c;margin-bottom:12px">Your feedback helps other students find us. Takes just 30 seconds.</div>'+
      '<a href="'+reviewLink+'" style="display:inline-block;padding:10px 22px;background:#f59e0b;color:#fff;text-decoration:none;border-radius:10px;font-weight:700;font-size:13px">⭐ Write a Google Review</a>'+
    '</td></tr>'+
  '</table>';
}

// ─── Config + auth (same hashing/token shape as store-apps-script.js) ──

function getCfg_(key, fallback) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Config'); if (!sh) return fallback || '';
  var vals = sh.getDataRange().getValues();
  var norm = function(s){ return String(s||'').toLowerCase().replace(/\s+/g,''); };
  var target = norm(key);
  for (var i = 1; i < vals.length; i++) {
    if (norm(vals[i][0]) === target) {
      var v = vals[i][1];
      return (v == null || v === '') ? (fallback || '') : String(v);
    }
  }
  return fallback || '';
}

function sha256Hex_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value || ''));
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] & 0xff;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

function constantTimeEq_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function verifyDashboardPin_(pin) {
  if (!pin) return false;
  var props = PropertiesService.getScriptProperties();
  var stored = props.getProperty('DASHBOARD_PIN_HASH') || '';
  if (stored) return constantTimeEq_(sha256Hex_(pin), stored);
  // Legacy: PIN still in Config sheet — migrate it to script properties and wipe from sheet
  var legacy = String(getCfg_('DashboardPIN', '') || '').trim();
  if (!legacy) return false;
  var match = constantTimeEq_(String(pin).trim(), legacy);
  if (match) {
    try {
      props.setProperty('DASHBOARD_PIN_HASH', sha256Hex_(legacy));
      clearPinFromConfig_();
    } catch (e) {}
  }
  return match;
}

function clearPinFromConfig_() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('Config'); if (!sh) return;
    var vals = sh.getDataRange().getValues();
    var norm = function(s){ return String(s||'').toLowerCase().replace(/\s+/g,''); };
    for (var i = 1; i < vals.length; i++) {
      if (norm(vals[i][0]) === 'dashboardpin') {
        sh.getRange(i + 1, 2).setValue('');
        return;
      }
    }
  } catch (e) {}
}

function changePin_(oldPin, newPin) {
  if (!oldPin || !newPin) return { ok: false, error: 'missing-args' };
  var newTrimmed = String(newPin).trim();
  if (!/^\d{4,8}$/.test(newTrimmed)) return { ok: false, error: 'PIN must be 4–8 digits' };
  if (!verifyDashboardPin_(oldPin)) return { ok: false, error: 'Current PIN is incorrect' };
  var props = PropertiesService.getScriptProperties();
  props.setProperty('DASHBOARD_PIN_HASH', sha256Hex_(newTrimmed));
  // Invalidate existing session tokens so re-login is required
  props.deleteProperty('DASHBOARD_TOKEN');
  clearPinFromConfig_();
  return { ok: true };
}

function getDashboardToken_() {
  var props = PropertiesService.getScriptProperties();
  syncDashboardTokenVersion_(props);
  var t = props.getProperty('DASHBOARD_TOKEN') || '';
  if (!t) {
    t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    try { props.setProperty('DASHBOARD_TOKEN', t); } catch (e) {}
  }
  return t;
}

function syncDashboardTokenVersion_(props) {
  // If script version changed since last token issue, force re-login once.
  var lastVer = props.getProperty('TOKEN_SCRIPT_VERSION') || '';
  if (lastVer !== String(SCRIPT_VERSION)) {
    props.deleteProperty('DASHBOARD_TOKEN');
    props.setProperty('TOKEN_SCRIPT_VERSION', String(SCRIPT_VERSION));
    return false;
  }
  return true;
}

function verifyDashboardToken_(token, required) {
  var props = PropertiesService.getScriptProperties();
  if (!syncDashboardTokenVersion_(props)) return false;
  var stored = props.getProperty('DASHBOARD_TOKEN') || '';
  if (!stored) return !required;
  return constantTimeEq_(token, stored);
}

function resetSessions() {
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('DASHBOARD_TOKEN');
  props.setProperty('TOKEN_SCRIPT_VERSION', String(SCRIPT_VERSION));
  Logger.log('✅ All dashboard sessions invalidated. Users must re-enter PIN.');
  return 'sessions-reset';
}

function migrateDashboardPin() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('DASHBOARD_PIN_HASH')) return 'already-migrated';
  var legacy = String(getCfg_('DashboardPIN', '') || '').trim();
  if (!legacy) return 'no-legacy-pin';
  props.setProperty('DASHBOARD_PIN_HASH', sha256Hex_(legacy));
  clearPinFromConfig_();
  return 'migrated';
}

/**
 * ─── FIRST-TIME PIN SETUP ──────────────────────────────────────────
 * Run this function ONCE from the Apps Script editor to set your PIN.
 *
 * How to use:
 *   1. Open Extensions → Apps Script in your Google Sheet
 *   2. Change the PIN below (must be 4–8 digits)
 *   3. Click ▶ Run
 *   4. Remove or blank out the PIN value before closing the editor
 *
 * The PIN is hashed with SHA-256 and stored in Script Properties.
 * It is NEVER written to the sheet.
 * ──────────────────────────────────────────────────────────────────
 */
function setupPin() {
  var PIN = '1234';  // ← CHANGE THIS, then Run, then clear it

  PIN = String(PIN).trim();
  if (!/^\d{4,8}$/.test(PIN)) {
    throw new Error('PIN must be 4–8 digits. Got: ' + PIN);
  }
  var props = PropertiesService.getScriptProperties();
  var existing = props.getProperty('DASHBOARD_PIN_HASH') || '';
  if (existing) {
    // Already set — use changePin_ from the dashboard instead
    throw new Error('A PIN is already configured. Use the "Change PIN" option in dashboard Settings to update it.');
  }
  props.setProperty('DASHBOARD_PIN_HASH', sha256Hex_(PIN));
  clearPinFromConfig_();
  Logger.log('✅ PIN set successfully. Clear the PIN value from this function before closing the editor.');
  return 'PIN set';
}

// ─── Shopkeeper email alert on new enrollment ──────────────────

function sendEnrollmentAlertEmail_(row, headers) {
  var to = getCfg_('ShopkeeperEmail', '');
  if (!to || to.indexOf('@') < 1) return;

  var hi = {};
  (headers || MEMBERS_HEADERS).forEach(function(h, i){ hi[h] = i; });

  var name     = String(row[hi['Name']]       || '—');
  var phone    = String(row[hi['Phone']]      || '—');
  var plan     = String(row[hi['Plan']]       || '—');
  var seat     = String(row[hi['Seat']]       || 'Not selected');
  var shift    = String(row[hi['Shift']]      || '—');
  var status   = String(row[hi['Status']]     || 'Pending');
  var expiry   = String(row[hi['ExpiryDate']] || '—');
  var memberId = String(row[hi['MemberID']]   || '—');
  var shop     = getCfg_('ShopName', 'Library');
  var dashUrl  = getCfg_('DashboardURL', '');

  var isPending = status === 'Pending';
  var subject   = (isPending ? '🟠 New enrollment awaiting approval' : '📚 New enrollment confirmed') + ' — ' + name + ' · ' + shop;

  var accentColor = isPending ? '#d97706' : '#0f766e';
  var statusLabel = isPending ? '⏳ Pending Approval' : '✅ Active';
  var statusBg    = isPending ? '#fef3c7' : '#d1fae5';
  var statusFg    = isPending ? '#92400e' : '#065f46';

  var dashSection = dashUrl
    ? '<tr><td align="center" style="padding-top:22px">'+
        '<a href="'+dashUrl+'" style="display:inline-block;padding:12px 28px;background:'+accentColor+';color:#fff;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px">'+
          (isPending ? '✓ Review &amp; Approve' : '📋 Open Dashboard')+
        '</a></td></tr>'
    : '';

  var html =
    '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<style>body{margin:0;padding:0;background:#f5f7fb;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif}</style>'+
    '</head><body>'+
    '<div style="max-width:520px;margin:28px auto;padding:0 16px">'+
      '<div style="background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08)">'+

        '<div style="background:linear-gradient(135deg,'+accentColor+' 0%,'+accentColor+'cc 100%);padding:26px 28px 22px">'+
          '<div style="font-size:12px;font-weight:700;color:rgba(255,255,255,.75);text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px">'+shop+'</div>'+
          '<div style="font-size:22px;font-weight:800;color:#fff;line-height:1.2">New Enrollment</div>'+
          '<div style="margin-top:10px;display:inline-block;background:'+statusBg+';color:'+statusFg+';border-radius:20px;padding:4px 12px;font-size:12px;font-weight:700">'+statusLabel+'</div>'+
        '</div>'+

        '<div style="padding:24px 28px">'+
          '<table width="100%" cellpadding="0" cellspacing="0">'+
            '<tr><td colspan="2" style="padding-bottom:16px;font-size:15px;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9">'+name+'</td></tr>'+
            '<tr><td style="padding:10px 0 0;font-size:12px;color:#94a3b8;width:110px;font-weight:600;text-transform:uppercase;letter-spacing:.05em">Member ID</td>'+
                '<td style="padding:10px 0 0;font-size:13px;font-weight:500;color:#334155;font-family:monospace">'+memberId+'</td></tr>'+
            '<tr><td style="padding:8px 0 0;font-size:12px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:.05em">Phone</td>'+
                '<td style="padding:8px 0 0;font-size:13px;font-weight:600;color:#0f172a"><a href="tel:'+phone+'" style="color:#0f766e;text-decoration:none">'+phone+'</a></td></tr>'+
            '<tr><td style="padding:8px 0 0;font-size:12px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:.05em">Plan</td>'+
                '<td style="padding:8px 0 0;font-size:13px;font-weight:600;color:#0f172a">'+plan+'</td></tr>'+
            '<tr><td style="padding:8px 0 0;font-size:12px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:.05em">Seat</td>'+
                '<td style="padding:8px 0 0;font-size:13px;color:#334155">'+seat+'  <span style="color:#94a3b8;font-size:11px">'+shift+'</span></td></tr>'+
            '<tr><td style="padding:8px 0 0;font-size:12px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:.05em">Expires</td>'+
                '<td style="padding:8px 0 0;font-size:13px;color:#334155">'+expiry+'</td></tr>'+
            dashSection+
          '</table>'+
        '</div>'+

        '<div style="padding:14px 28px;background:#f8fafc;border-top:1px solid #f1f5f9;text-align:center">'+
          '<p style="margin:0;font-size:11px;color:#94a3b8">StorePro · '+shop+'</p>'+
        '</div>'+

      '</div>'+
    '</div>'+
    '</body></html>';

  var plain =
    'New enrollment at ' + shop + '\n\n' +
    'Name     : ' + name + '\n' +
    'Phone    : ' + phone + '\n' +
    'Plan     : ' + plan + '\n' +
    'Seat     : ' + seat + ' ' + shift + '\n' +
    'Expires  : ' + expiry + '\n' +
    'Status   : ' + status + '\n' +
    'Member ID: ' + memberId + '\n' +
    (dashUrl ? '\nOpen dashboard: ' + dashUrl : '');

  MailApp.sendEmail({ to: to, subject: subject, body: plain, htmlBody: html, name: shop });
}

// ─── Optional new-member alert (Telegram if configured) ────────

function sendNewMemberAlert_(row, headers) {
  var token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN') || '';
  var chatIds = (PropertiesService.getScriptProperties().getProperty('TELEGRAM_CHAT_IDS') || '').split(',').filter(Boolean);
  if (!token || !chatIds.length) return;
  var headerIdx = {};
  (headers || MEMBERS_HEADERS).forEach(function(h, i){ headerIdx[h] = i; });
  var status = String(row[headerIdx['Status']] || 'Active');
  var prefix = status === 'Pending' ? '🟠 Awaiting approval — ' : '📚 New enrollment — ';
  var lines = [
    prefix + getCfg_('ShopName','Library'),
    '👤 ' + (row[headerIdx['Name']] || '—'),
    '📱 ' + (row[headerIdx['Phone']] || '—'),
    '📅 ' + (row[headerIdx['Plan']] || '—') + '  •  Seat ' + (row[headerIdx['Seat']] || '—') + '  •  Shift ' + (row[headerIdx['Shift']] || '—'),
    '⏰ Expires ' + (row[headerIdx['ExpiryDate']] || '—')
  ];
  chatIds.forEach(function(id){
    try {
      UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'post',
        payload: { chat_id: id, text: lines.join('\n') },
        muteHttpExceptions: true
      });
    } catch (e) {}
  });
}


// ═══════════════════════════════════
// ─── One-time payment restore ──────────────────────────────────

function restorePaymentsFromArchive_() {
  var sh = getMembersSheet_();
  var info = membersIndex_(sh);
  var archSh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Members_Archive');
  var archInfo = archSh ? membersIndex_(archSh) : null;

  // Build archive lookup: memberId → most recent archived TotalPaid
  var archMap = {};
  if (archInfo) {
    archInfo.rows.forEach(function(row) {
      var mid = String(row[archInfo.idx['MemberID']] || '').trim();
      var tp = parseFloat(String(row[archInfo.idx['TotalPaid']] || '').replace(/[^\d.]/g,'')) || 0;
      var reason = String(row[archInfo.idx['ArchivedReason']] || '');
      if (mid && tp > 0 && reason === 'Renewed') {
        // Keep the highest TotalPaid found (most recent meaningful payment)
        if (!archMap[mid] || tp > archMap[mid]) archMap[mid] = tp;
      }
    });
  }

  var fixed = 0, skipped = 0;
  var idCol = info.idx['MemberID'];
  var tpCol = info.idx['TotalPaid'];
  var statusCol = info.idx['Status'];

  for (var i = 0; i < info.rows.length; i++) {
    var row = info.rows[i];
    var status = String(row[statusCol] || '').toLowerCase();
    if (status !== 'active') { skipped++; continue; }

    var mid = String(row[idCol] || '').trim();
    var currentTp = String(row[tpCol] || '').trim();

    // Only fix members where TotalPaid is empty or '0'
    if (currentTp !== '' && currentTp !== '0') { skipped++; continue; }

    // Restore from archive if available
    if (archMap[mid] && tpCol != null) {
      sh.getRange(i + 2, tpCol + 1).setValue(String(archMap[mid]));
      fixed++;
    } else {
      skipped++;
    }
  }

  return { fixed: fixed, skipped: skipped };
}

// REVENUE HISTORY
// ═══════════════════════════════════

function getOrCreateRevenueHistorySheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Revenue_History');
  if (!sh) {
    sh = ss.insertSheet('Revenue_History');
    var h = ['CycleLabel','CycleStart','CycleEnd','Revenue','Discount','TotalSettled','MemberCount','SavedAt'];
    sh.getRange(1,1,1,h.length).setValues([h]).setFontWeight('bold').setBackground('#0f766e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1,150);sh.setColumnWidth(2,110);sh.setColumnWidth(3,110);
  }
  return sh;
}

function cycleForDate_(d) {
  var day=d.getDate(),m=d.getMonth(),y=d.getFullYear();
  var s,e;
  if(day>=26){s=new Date(y,m,26);e=new Date(y,m+1,25);}
  else{s=new Date(y,m-1,26);e=new Date(y,m,25);}
  e.setHours(23,59,59,999);
  return{start:s,end:e};
}

function cycleLabel_(s,e){
  var mo=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return mo[s.getMonth()]+' 26–'+mo[e.getMonth()]+' 25';
}

function fmtDate_(d){return Utilities.formatDate(d,'Asia/Kolkata','yyyy-MM-dd');}

function snapshotCycle_() {
  // Snapshot the most-recently COMPLETED cycle (end date strictly in the past)
  var today=new Date();
  var day=today.getDate(),m=today.getMonth(),y=today.getFullYear();
  var prevStart,prevEnd;
  if(day>=26){prevStart=new Date(y,m-1,26);prevEnd=new Date(y,m,25);}
  else{prevStart=new Date(y,m-2,26);prevEnd=new Date(y,m-1,25);}
  prevEnd.setHours(23,59,59,999);
  if(prevEnd>=today)return{skipped:true,reason:'cycle not yet ended'};

  var label=cycleLabel_(prevStart,prevEnd);
  var sh=getOrCreateRevenueHistorySheet_();
  var vals=sh.getDataRange().getValues();
  for(var i=1;i<vals.length;i++){if(String(vals[i][0]).trim()===label)return{skipped:true,label:label};}

  var msh=getMembersSheet_();
  var info=membersIndex_(msh);
  var revenue=0,discount=0,count=0;
  info.rows.forEach(function(row){
    var status=String(row[info.idx['Status']]||'').toLowerCase();
    if(status==='rejected')return;
    var rawPd=info.idx['PaymentDate']!=null?String(row[info.idx['PaymentDate']]||''):'';
    var sd=parseDate_(rawPd)||parseDate_(String(row[info.idx['StartDate']]||''));
    if(!sd||sd<prevStart||sd>prevEnd)return;
    revenue+=parseFloat(String(row[info.idx['TotalPaid']]||'').replace(/[^\d.]/g,''))||0;
    discount+=parseFloat(String(row[info.idx['Discount']]||'').replace(/[^\d.]/g,''))||0;
    count++;
  });
  var now=new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
  sh.appendRow([label,fmtDate_(prevStart),fmtDate_(prevEnd),revenue,discount,revenue+discount,count,now]);
  return{saved:true,label:label,revenue:revenue,discount:discount,totalSettled:revenue+discount,memberCount:count};
}

function forceSnapshotCycle_() {
  var today=new Date();
  var day=today.getDate(),m=today.getMonth(),y=today.getFullYear();
  var prevStart,prevEnd;
  if(day>=26){prevStart=new Date(y,m-1,26);prevEnd=new Date(y,m,25);}
  else{prevStart=new Date(y,m-2,26);prevEnd=new Date(y,m-1,25);}
  prevEnd.setHours(23,59,59,999);
  if(prevEnd>=today)return{skipped:true,reason:'cycle not yet ended'};

  var label=cycleLabel_(prevStart,prevEnd);
  var sh=getOrCreateRevenueHistorySheet_();
  var vals=sh.getDataRange().getValues();

  // Find and delete existing row for this cycle label
  var deletedOld=false;
  for(var i=vals.length-1;i>=1;i--){
    if(String(vals[i][0]).trim()===label){sh.deleteRow(i+1);deletedOld=true;break;}
  }

  // Re-compute
  var msh=getMembersSheet_();
  var info=membersIndex_(msh);
  var revenue=0,discount=0,count=0;
  info.rows.forEach(function(row){
    var status=String(row[info.idx['Status']]||'').toLowerCase();
    if(status==='rejected')return;
    var rawPd=info.idx['PaymentDate']!=null?String(row[info.idx['PaymentDate']]||''):'';
    var sd=parseDate_(rawPd)||parseDate_(String(row[info.idx['StartDate']]||''));
    if(!sd||sd<prevStart||sd>prevEnd)return;
    revenue+=parseFloat(String(row[info.idx['TotalPaid']]||'').replace(/[^\d.]/g,''))||0;
    discount+=parseFloat(String(row[info.idx['Discount']]||'').replace(/[^\d.]/g,''))||0;
    count++;
  });
  var now=new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
  sh.appendRow([label,fmtDate_(prevStart),fmtDate_(prevEnd),revenue,discount,revenue+discount,count,now]);
  return{updated:true,label:label,revenue:revenue,discount:discount,totalSettled:revenue+discount,memberCount:count,deletedOld:deletedOld};
}

function resnapshotCycleForDate_(dateStr) {
  if (!dateStr) return { skipped: true, reason: 'no-date' };
  var d = parseDate_(dateStr);
  if (!d) return { skipped: true, reason: 'invalid-date' };

  var today = new Date();
  var cycle = cycleForDate_(d);

  // Only re-snapshot past cycles, not the current one
  if (cycle.end >= today) return { skipped: true, reason: 'current-or-future-cycle' };

  var label = cycleLabel_(cycle.start, cycle.end);
  var sh = getOrCreateRevenueHistorySheet_();
  var vals = sh.getDataRange().getValues();

  // Delete existing row for this cycle
  var deleted = false;
  for (var i = vals.length - 1; i >= 1; i--) {
    if (String(vals[i][0]).trim() === label) { sh.deleteRow(i + 1); deleted = true; break; }
  }

  // Re-compute from Members sheet
  var msh = getMembersSheet_();
  var info = membersIndex_(msh);
  var revenue = 0, discount = 0, count = 0;
  info.rows.forEach(function(row) {
    var status = String(row[info.idx['Status']] || '').toLowerCase();
    if (status === 'rejected') return;
    var rawPd = info.idx['PaymentDate'] != null ? String(row[info.idx['PaymentDate']] || '') : '';
    var sd = parseDate_(rawPd) || parseDate_(String(row[info.idx['StartDate']] || ''));
    if (!sd || sd < cycle.start || sd > cycle.end) return;
    revenue += parseFloat(String(row[info.idx['TotalPaid']] || '').replace(/[^\d.]/g, '')) || 0;
    discount += parseFloat(String(row[info.idx['Discount']] || '').replace(/[^\d.]/g, '')) || 0;
    count++;
  });

  var now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  sh.appendRow([label, fmtDate_(cycle.start), fmtDate_(cycle.end), revenue, discount, revenue + discount, count, now]);
  return { updated: true, label: label, totalSettled: revenue + discount, memberCount: count, deleted: deleted };
}

function backfillRevenue_() {
  var allRows=[];
  var msh=getMembersSheet_();
  var mInfo=membersIndex_(msh);
  mInfo.rows.forEach(function(r){allRows.push({row:r,idx:mInfo.idx});});
  try{
    var ss=SpreadsheetApp.getActiveSpreadsheet();
    var ash=ss.getSheetByName('Members_Archive');
    if(ash){var aInfo=membersIndex_(ash);aInfo.rows.forEach(function(r){allRows.push({row:r,idx:aInfo.idx});});}
  }catch(e){}

  var cycleMap={};
  var today=new Date();
  allRows.forEach(function(entry){
    var row=entry.row,idx=entry.idx;
    var status=String(row[idx['Status']]||'').toLowerCase();
    if(status==='rejected')return;
    var rawPd2=idx['PaymentDate']!=null?String(row[idx['PaymentDate']]||''):'';
    var sd=parseDate_(rawPd2)||parseDate_(String(row[idx['StartDate']]||''));
    if(!sd)return;
    var c=cycleForDate_(sd);
    if(c.end>=today)return; // skip in-progress cycle
    var label=cycleLabel_(c.start,c.end);
    if(!cycleMap[label])cycleMap[label]={start:c.start,end:c.end,revenue:0,discount:0,count:0};
    cycleMap[label].revenue+=parseFloat(String(row[idx['TotalPaid']]||'').replace(/[^\d.]/g,''))||0;
    cycleMap[label].discount+=parseFloat(String(row[idx['Discount']]||'').replace(/[^\d.]/g,''))||0;
    cycleMap[label].count++;
  });

  var sh=getOrCreateRevenueHistorySheet_();
  var existing={};
  var vals=sh.getDataRange().getValues();
  for(var i=1;i<vals.length;i++)existing[String(vals[i][0]).trim()]=true;

  var labels=Object.keys(cycleMap).sort(function(a,b){return cycleMap[a].start-cycleMap[b].start;});
  var inserted=0,skipped=0;
  var now=new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
  labels.forEach(function(label){
    if(existing[label]){skipped++;return;}
    var c=cycleMap[label];
    sh.appendRow([label,fmtDate_(c.start),fmtDate_(c.end),c.revenue,c.discount,c.revenue+c.discount,c.count,now]);
    inserted++;
  });
  return{inserted:inserted,skipped:skipped};
}

function getRevenueSummary_() {
  var sh=getOrCreateRevenueHistorySheet_();
  var vals=sh.getDataRange().getValues();
  if(vals.length<2)return[];
  var headers=vals[0];
  return vals.slice(1).map(function(row){
    var obj={};headers.forEach(function(h,i){obj[String(h).toLowerCase().replace(/\s+/g,'')]=row[i];});return obj;
  });
}

// ═══════════════════════════════════
// COMPLAINTS
// ═══════════════════════════════════
function getOrCreateComplaintsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Complaints');
  if (!sheet) {
    sheet = ss.insertSheet('Complaints');
    sheet.getRange(1, 1, 1, 12).setValues([[
      'Complaint ID', 'Date & Time', 'Name', 'Phone', 'Email',
      'Seat / Member ID', 'Category', 'Priority', 'Subject',
      'Description', 'Rating', 'Status'
    ]]);
    sheet.getRange(1, 1, 1, 12)
      .setFontWeight('bold')
      .setBackground('#b91c1c')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 120);
    sheet.setColumnWidth(2, 155);
    sheet.setColumnWidth(3, 140);
    sheet.setColumnWidth(9, 200);
    sheet.setColumnWidth(10, 320);
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, 12).setNumberFormat('@');
  }
  return sheet;
}

function saveComplaint_(p) {
  if (!p || typeof p !== 'object') p = {};
  var sheet = getOrCreateComplaintsSheet_();
  var complaintId = p.complaintid || p.complaintId || ('CMP-' + new Date().getTime().toString(36).toUpperCase().slice(-6));
  var date = p.date || new Date().toLocaleString('en-IN');
  var priority = p.priority || 'Low';
  try { sheet.getRange(sheet.getLastRow() + 1, 1, 1, 12).setNumberFormat('@'); } catch (_) {}
  sheet.appendRow([
    complaintId, date,
    p.name || '', p.phone || '', p.email || '', p.seat || '',
    p.category || '', priority, p.subject || '',
    p.description || '', p.rating || '', p.status || 'Open'
  ]);
  try {
    var row = sheet.getLastRow();
    var bg = { 'High': '#fef2f2', 'Medium': '#fffbeb', 'Low': '#f0fdf4' }[priority] || '#f0fdf4';
    sheet.getRange(row, 1, 1, 12).setBackground(bg).setNumberFormat('@');
  } catch (_) {}
  try { sendComplaintAlertEmail_(p, complaintId); } catch (_) {}
}

function sendComplaintAlertEmail_(p, complaintId) {
  var to = getCfg_('ShopkeeperEmail', '');
  if (!to || to.indexOf('@') < 1) return;
  var shop = getCfg_('ShopName', 'Library');
  var priority = p.priority || 'Low';
  var category = p.category || 'General';
  var dashUrl  = getCfg_('DashboardURL', '');
  var priorityColor = { 'High': '#dc2626', 'Medium': '#d97706', 'Low': '#16a34a' }[priority] || '#64748b';
  var priorityBg    = { 'High': '#fef2f2', 'Medium': '#fffbeb', 'Low': '#f0fdf4' }[priority] || '#f8fafc';
  var subject = '⚠️ [' + priority + ' Priority] New Complaint — ' + (p.subject || 'No subject') + ' · ' + shop;
  var rows = [
    ['Complaint ID', complaintId],
    ['Category',     category],
    ['Priority',     priority],
    ['Subject',      p.subject || '—'],
    ['Description',  p.description || '—'],
    ['Name',         p.name || 'Anonymous'],
    ['Phone',        p.phone || '—'],
    ['Seat',         p.seat || '—'],
    ['Submitted',    p.date || new Date().toLocaleString('en-IN')]
  ];
  var tableRows = rows.map(function(r){
    return '<tr><td style="padding:7px 0;font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:.05em;width:120px;vertical-align:top">'+r[0]+'</td>'+
           '<td style="padding:7px 0;font-size:13.5px;color:#0f172a;font-weight:500;vertical-align:top">'+String(r[1])+'</td></tr>';
  }).join('');
  var html =
    '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<style>body{margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif}</style></head>'+
    '<body><div style="max-width:520px;margin:28px auto;padding:0 16px">'+
      '<div style="background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08)">'+
        '<div style="background:linear-gradient(135deg,#1e293b 0%,#334155 100%);padding:26px 28px 22px">'+
          '<div style="display:inline-flex;align-items:center;gap:8px;background:'+priorityBg+';border-radius:8px;padding:4px 12px;margin-bottom:12px">'+
            '<span style="width:8px;height:8px;border-radius:50%;background:'+priorityColor+';display:inline-block"></span>'+
            '<span style="font-size:11px;font-weight:700;color:'+priorityColor+';text-transform:uppercase;letter-spacing:.06em">'+priority+' Priority</span>'+
          '</div>'+
          '<div style="font-size:21px;font-weight:800;color:#fff;line-height:1.25;margin-bottom:4px">New Complaint Received</div>'+
          '<div style="font-size:13px;color:rgba(255,255,255,.65)">'+shop+'</div>'+
        '</div>'+
        '<div style="padding:24px 28px">'+
          '<div style="background:#f8fafc;border-radius:12px;padding:4px 18px;margin-bottom:20px">'+
            '<table width="100%" cellpadding="0" cellspacing="0">'+tableRows+'</table>'+
          '</div>'+
          (dashUrl?'<div style="text-align:center"><a href="'+dashUrl+'" style="display:inline-block;padding:12px 32px;background:#0f766e;color:#fff;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px">Open Dashboard →</a></div>':'')+'</div>'+
        '<div style="padding:12px 28px;background:#f8fafc;border-top:1px solid #f1f5f9;text-align:center">'+
          '<p style="margin:0;font-size:11px;color:#94a3b8">StorePro · '+shop+'</p></div>'+
      '</div></div></body></html>';
  var plain = 'New complaint at '+shop+'\n\nID: '+complaintId+'\nCategory: '+category+'\nPriority: '+priority+'\nSubject: '+(p.subject||'—')+'\nDescription: '+(p.description||'—')+'\nName: '+(p.name||'Anonymous')+'\nPhone: '+(p.phone||'—')+'\nSeat: '+(p.seat||'—')+(dashUrl?'\n\nDashboard: '+dashUrl:'');
  MailApp.sendEmail({ to: to, subject: subject, body: plain, htmlBody: html, name: shop });
}

function updateComplaintStatus_(complaintId, newStatus) {
  if (!complaintId || !newStatus) return 'missing params';
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Complaints');
  if (!sheet) return 'no sheet';
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === complaintId.trim()) {
      sheet.getRange(i + 1, 12).setValue(newStatus);
      var bg = { 'Open': '#dbeafe', 'In Progress': '#fffbeb', 'Resolved': '#f0fdf4', 'Closed': '#f8fafc' }[newStatus] || '#fff';
      sheet.getRange(i + 1, 1, 1, 12).setBackground(bg);
      return 'updated';
    }
  }
  return 'not found';
}
