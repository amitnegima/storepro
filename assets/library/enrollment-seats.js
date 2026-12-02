// Shared by the two enrollment layouts after an availability change.
function readEnrollmentConfig_(response) {
  parseRows(response).forEach(function(row) {
    var keys = Object.keys(row);
    var key = row.key || row.config || row.name || row.setting || row[''] || row[keys[0]];
    var value = row.value || row.val || row[keys[1]];
    if (key) config[String(key).toLowerCase().replace(/\s+/g, '')] = String(value || '').trim();
  });
}

function refreshEnrollmentSeats_() {
  selectedSeat = '';
  floorTouched = false;
  $('holdBanner').classList.remove('show');
  gviz(SHEET_ID, 'Config', function(response) {
    if (response && response.table) {
      config = {};
      readEnrollmentConfig_(response);
    }
    gviz(SHEET_ID, 'Members', function(memberResponse) {
      if (memberResponse && memberResponse.table) members = parseRows(memberResponse);
      if (typeof renderShiftCounter === 'function') renderShiftCounter();
      renderShifts();
      renderSeatMap();
      recomputeTotal();
    });
  });
}

async function postEnrollment_(params) {
  var response = await fetch(SCRIPT_URL, {
    method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(params)
  });
  if (!response.ok) throw new Error('Enrollment request failed');
  var text = (await response.text()).trim();
  if (text === params.memberId || text === 'duplicate-id-skipped') return { ok: true };
  if (text === 'Error: Floor is locked') return { error: 'This floor is locked. Choose a seat on an open floor.' };
  var result = JSON.parse(text);
  if (result && typeof result.error === 'string') return result;
  throw new Error('Unexpected enrollment response');
}
