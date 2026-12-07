// Public listing feed and booking requests for the private ride spreadsheet.
// Only columns listed below are returned; never put passenger or credential data here.
var RIDE_HEADERS = ['RideID','Status','Public','DriverConsent','Vehicle','VehicleType','From','To','TravelDate','Pickup','FrontSeats','MiddleSeats','BackSeats','FrontFare','MiddleFare','BackFare','OccupiedSeats','Advance','RefundTerms','DriverName','DriverPhone','DriverWhatsApp','Bags','AirConditioning','UpdatedAt'];
var RIDE_STOPS_HEADER = 'ViaStops';
var RIDE_BOOKED_HEADER = 'BookedSeats';

function setupRideListings() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('PublicRides') || ss.insertSheet('PublicRides');
  if (sh.getLastRow() !== 0) throw new Error('PublicRides is not empty; no changes made.');
  var headers = RIDE_HEADERS.concat(RIDE_STOPS_HEADER, RIDE_BOOKED_HEADER);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.setFrozenRows(1);
  PropertiesService.getScriptProperties().setProperty('RIDE_SPREADSHEET_ID', ss.getId());
}
function doGet(e) {
  if (e && e.parameter && e.parameter.confirm) return driverConfirmationPage_(e.parameter.confirm);
  try { return ContentService.createTextOutput(JSON.stringify(readRideListings_())).setMimeType(ContentService.MimeType.JSON); }
  catch (e) { return ContentService.createTextOutput(JSON.stringify({error:'listing_unavailable'})).setMimeType(ContentService.MimeType.JSON); }
}
function readViaStops_(value, from, to) {
  var stops = String(value || '').split(/[|\n]/).map(function(stop) { return stop.trim(); }).filter(Boolean);
  if (stops.length > 6) return null;
  var seen = new Set([from.toLowerCase(), to.toLowerCase()]);
  for (var i = 0; i < stops.length; i++) {
    var key = stops[i].toLowerCase();
    if (stops[i].length > 60 || seen.has(key)) return null;
    seen.add(key);
  }
  return stops;
}
function readRideListings_() {
  var id = PropertiesService.getScriptProperties().getProperty('RIDE_SPREADSHEET_ID');
  if (!id) throw new Error('Run setupRideListings first');
  var sh = SpreadsheetApp.openById(id).getSheetByName('PublicRides');
  if (!sh) throw new Error('PublicRides missing');
  var rows = sh.getDataRange().getValues();
  if (!rows.length) throw new Error('Headers missing');
  var keys = rows.shift().map(function(x) { return String(x).trim(); });
  if (RIDE_HEADERS.some(function(h) { return keys.indexOf(h) < 0; })) throw new Error('Headers missing');
  var stopsColumn = keys.indexOf(RIDE_STOPS_HEADER);
  var bookedColumn = keys.indexOf(RIDE_BOOKED_HEADER);
  var now = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  var rides = [];
  rows.forEach(function(row) {
    var v = {}; RIDE_HEADERS.forEach(function(h){ v[h] = row[keys.indexOf(h)]; });
    if (!/^(yes|true|1)$/i.test(String(v.Public).trim()) || !/^(yes|true|1)$/i.test(String(v.DriverConsent).trim()) || String(v.Status).toLowerCase().trim() !== 'open') return;
    var day = v.TravelDate instanceof Date ? Utilities.formatDate(v.TravelDate, 'Asia/Kolkata', 'yyyy-MM-dd') : String(v.TravelDate).trim();
    var phone = String(v.DriverPhone).replace(/[^0-9]/g, '').slice(-10);
    var whatsapp = String(v.DriverWhatsApp || v.DriverPhone).replace(/[^0-9]/g, '').slice(-10);
    var layout = [v.FrontSeats,v.MiddleSeats,v.BackSeats].map(Number);
    var fares = [v.FrontFare,v.MiddleFare,v.BackFare].map(Number);
    var occupied = String(v.OccupiedSeats || '').split(',').map(function(x){return x.trim().toUpperCase();}).filter(Boolean);
    if (layout.some(function(n,i){return !Number.isInteger(n) || n < (i===2?0:1) || n>4;})) return;
    var ids = []; layout.forEach(function(n,i){for (var k=1;k<=n;k++) ids.push('FMR'[i]+k);});
    var id = String(v.RideID).trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || !/^[6-9][0-9]{9}$/.test(phone) || !/^[6-9][0-9]{9}$/.test(whatsapp) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day || day < now || !String(v.DriverName).trim() || !String(v.From).trim() || !String(v.To).trim() || !String(v.Vehicle).trim() || !String(v.Pickup).trim() || !/^(Max|SUV|Car)$/.test(String(v.VehicleType)) || layout.some(function(n,i){return !Number.isInteger(n) || n < (i===2?0:1) || n>4;}) || fares.some(function(n,i){return !Number.isInteger(n) || (layout[i] ? n<1 || n>100000 : n!==0);}) || occupied.some(function(x){return ids.indexOf(x)<0;}) || new Set(occupied).size!==occupied.length) return;
    var advance = Number(v.Advance || 0), bags = Number(v.Bags || 0);
    if (!Number.isInteger(advance) || advance<0 || advance>Math.min.apply(null,fares.filter(Boolean)) || !Number.isInteger(bags) || bags<0 || bags>3 || (advance && !String(v.RefundTerms).trim())) return;
    var from = String(v.From).trim(), to = String(v.To).trim();
    var stops = stopsColumn < 0 ? [] : readViaStops_(row[stopsColumn], from, to);
    if (!stops) return;
    var ride = {id:id, name:String(v.Vehicle).trim(), type:String(v.VehicleType), from:from, to:to, stops:stops, day:day, pickup:String(v.Pickup).trim(), layout:layout, fares:fares, occupied:occupied, free:ids.length-occupied.length, advance:advance, policy:String(v.RefundTerms || '').trim(), bags:bags, ac:/^(yes|true|1)$/i.test(String(v.AirConditioning).trim()), driver:{name:String(v.DriverName).trim(),phone:phone,whatsapp:whatsapp,experience:null,photo:null}, sheetListing:true};
    var bookedValue = bookedColumn < 0 ? '' : String(row[bookedColumn] ?? '').trim().toUpperCase();
    if (bookedValue) {
      var booked = bookedValue === 'NONE' ? [] : bookedValue.split(',').map(function(seat) { return seat.trim(); });
      if (new Set(booked).size !== booked.length || booked.some(function(seat) { return occupied.indexOf(seat) < 0; })) return;
      ride.bookedSeats = booked;
      ride.booked = booked.length;
      ride.blocked = occupied.length - booked.length;
    }
    rides.push(ride);
  });
  applyTrackedSeats_(rides, SpreadsheetApp.openById(id));
  return {rides:rides.slice(0,100), examples:false};
}

// The ledger stays private. Only confirmed seat IDs are merged into the public feed.
var REQUEST_HEADERS = ['Reference','RideID','TravelDay','DriverPhone','Seats','Fare','Token','TripSnapshot','Passenger','PickupRequest','Note','CreatedAt','Status'];
function ledger_(book, create) {
  var sheet = book.getSheetByName('BookingRequests');
  if (!sheet && create) sheet = book.insertSheet('BookingRequests');
  if (sheet && create && !sheet.getLastRow()) {
    sheet.appendRow(REQUEST_HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}
function ledgerRows_(sheet) {
  if (!sheet || !sheet.getLastRow()) return [];
  var rows = sheet.getDataRange().getValues();
  if (JSON.stringify(rows.shift()) !== JSON.stringify(REQUEST_HEADERS)) throw new Error('Check BookingRequests column headers.');
  return rows;
}
function applyTrackedSeats_(rides, book) {
  var rows = ledgerRows_(ledger_(book, false));
  rides.forEach(function(ride) {
    var occupied = new Set(ride.occupied);
    var known = new Set(ride.bookedSeats || []);
    var manualCountKnown = Number.isInteger(ride.booked) || !occupied.size;
    var added = 0;
    rows.forEach(function(row) {
      if (row[12] !== 'Confirmed' || String(row[1]) !== ride.id || String(row[2]) !== 'day:' + ride.day || String(row[3]) !== ride.driver.phone) return;
      String(row[4]).split(',').forEach(function(seat) {
        var rowIndex = 'FMR'.indexOf(seat[0]);
        if (!/^[FMR][1-4]$/.test(seat) || Number(seat[1]) > ride.layout[rowIndex]) return;
        known.add(seat);
        if (!occupied.has(seat)) { occupied.add(seat); added++; }
      });
    });
    ride.occupied = Array.from(occupied);
    ride.free -= added;
    ride.bookedSeats = Array.from(known);
    if (manualCountKnown) {
      ride.booked = known.size;
      ride.blocked = occupied.size - known.size;
    }
  });
}
function bookDb_() {
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('RIDE_SPREADSHEET_ID'));
}
function hash_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8));
}
function onOpen() {
  SpreadsheetApp.getUi().createMenu('BookMax').addItem('Set driver confirmation key', 'setRideDriverKey_').addToUi();
}
function setRideDriverKey_() {
  var ui = SpreadsheetApp.getUi();
  var p = ui.prompt('Driver mobile number', 'Enter the 10-digit DriverPhone from PublicRides.', ui.ButtonSet.OK_CANCEL);
  if (p.getSelectedButton() !== ui.Button.OK) return;
  var phone = p.getResponseText().trim();
  if (!/^[6-9]\d{9}$/.test(phone)) return ui.alert('Enter a valid driver mobile number.');
  var key = ui.prompt('Driver confirmation key', 'Enter the driver’s existing 32-character private key, or leave blank to issue a new Sheets key.', ui.ButtonSet.OK_CANCEL);
  if (key.getSelectedButton() !== ui.Button.OK) return;
  var given = key.getResponseText().trim(), value = given || Utilities.getUuid().replace(/-/g,'');
  if (!/^[\w-]{32}$/.test(value)) return ui.alert('The driver key must have 32 characters.');
  PropertiesService.getScriptProperties().setProperty('driver:' + phone, hash_(value));
  ui.alert(given ? 'Driver key registered.' : 'Share this key privately with this driver: ' + value);
}
function currentRide_(id) {
  var rides = readRideListings_().rides.filter(function(r) { return r.id === id; });
  if (rides.length !== 1) throw new Error('Ride unavailable.');
  return rides[0];
}
function snapshot_(r) {
  return hash_(JSON.stringify([r.day,r.from,r.to,r.stops,r.pickup,r.driver.phone,r.layout,r.fares,r.advance,r.policy]));
}
function plainCell_(v,max) {
  if (typeof v !== 'string' || v.length > max) throw new Error('Check passenger details.');
  return v.trim() ? "'" + v.trim() : '';
}
function trackRequest_(p) {
  if (!/^[a-f0-9-]{36}$/.test(p.ref) || typeof p.ride !== 'string') throw new Error('Invalid reference.');
  var r = currentRide_(p.ride), sample = /^sample-/i.test(r.id);
  var chosen = p.seats;
  if (!Array.isArray(chosen) || !chosen.length || chosen.length > 12 || new Set(chosen).size !== chosen.length) throw new Error('Check seats.');
  var fare = 0;
  chosen.forEach(function(s) {
    var row = 'FMR'.indexOf(String(s)[0]);
    if (!/^[FMR][1-4]$/.test(s) || Number(s[1]) > r.layout[row]) throw new Error('Check seats.');
    fare += r.fares[row];
  });
  if (p.fare !== fare || p.token !== r.advance * chosen.length || p.day !== r.day || p.policy !== r.policy ||
      JSON.stringify(p.route) !== JSON.stringify([r.from,r.to,r.stops,r.pickup])) throw new Error('Ride changed. Refresh and review again.');
  if (!sample && !PropertiesService.getScriptProperties().getProperty('driver:' + r.driver.phone)) throw new Error('Ask the operator to activate the driver’s confirmation key.');
  var sheet = ledger_(bookDb_(), true), rows = ledgerRows_(sheet);
  var prior = rows.find(function(row) {return row[0] === p.ref;});
  var result = {ref:p.ref,sample:sample};
  if (prior) {
    if (prior[1] !== r.id || prior[4] !== chosen.join(',') || prior[7] !== snapshot_(r)) throw new Error('Request changed.');
    return result;
  }
  if (chosen.some(function(s) {return r.occupied.indexOf(s) >= 0;})) throw new Error('Seats changed. Refresh and choose again.');
  if (!sample && !String(p.name || '').trim()) throw new Error('Enter passenger name.');
  var recent = rows.filter(function(row) {return row[1] === r.id && Number(row[11]) > Date.now()-3600000;});
  if (recent.length >= 120) throw new Error('Too many requests. Try again later.');
  sheet.appendRow([p.ref,"'" + r.id,'day:'+r.day,"'"+r.driver.phone,chosen.join(','),fare,p.token,snapshot_(r),
    sample ? 'Test passenger' : plainCell_(p.name,70),sample ? '' : plainCell_(p.pickup,120),sample ? '' : plainCell_(p.note,240),Date.now(),sample ? 'Test' : 'Requested']);
  return result;
}
function doPost(e) {
  var lock = LockService.getScriptLock(), result;
  try {
    if (e.postData.contents.length > 4000) throw new Error('Invalid request.');
    var p = JSON.parse(e.postData.contents);
    lock.waitLock(10000);
    result = p.data ? mirrorDriverRequest_(p) : trackRequest_(p);
    SpreadsheetApp.flush();
  } catch (err) { result = {error:String(err.message).slice(0,140)}; }
  finally { if (lock.hasLock()) lock.releaseLock(); }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
function mirrorDriverRequest_(p) {
  var secret = PropertiesService.getScriptProperties().getProperty('BOOKMAX_TRACKING_KEY');
  if (!secret || secret.length < 32 || typeof p.data !== 'string') throw new Error('Tracking unavailable.');
  var sig = Utilities.computeHmacSha256Signature(p.data,secret).map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');
  if (sig !== p.sig) throw new Error('Invalid tracking event.');
  var e = JSON.parse(p.data);
  if (!Number.isFinite(e.time) || Math.abs(Date.now()-e.time)>300000) throw new Error('Expired tracking event.');
  if (e.op === 'sheetDriverKey') {
    if (!/^[6-9]\d{9}$/.test(e.phone) || (e.hash !== null && !/^[\w-]{43}=$/.test(e.hash))) throw new Error('Invalid key registration.');
    var props = PropertiesService.getScriptProperties(), prop = 'driver:'+e.phone;
    if (e.hash === null) props.deleteProperty(prop);
    else {
      if (!readRideListings_().rides.some(function(r){return !/^sample-/i.test(r.id) && r.driver.phone === e.phone;})) throw new Error('Add a real, consented ride for this mobile number first.');
      props.setProperty(prop,e.hash);
    }
    return {ref:e.ref};
  }
  if (!['requested','confirmed','cancelled'].includes(e.status)) throw new Error('Invalid tracking event.');
  var sheet = ledger_(bookDb_(),true), rows = ledgerRows_(sheet), pos = rows.findIndex(function(row){return row[0] === e.ref;});
  var status = 'Workspace '+e.status;
  if (pos < 0) sheet.appendRow([e.ref,"'"+e.ride,'','',''+e.seats.join(','),e.fare,e.advance,'Workspace',plainCell_(e.passenger,70),plainCell_(e.pickup,120),plainCell_(e.note,240),e.time,status]);
  else if (rows[pos][7] !== 'Workspace' || String(rows[pos][1]) !== e.ride) throw new Error('Conflicting reference.');
  else if (rows[pos][12] === 'Workspace requested' || status === 'Workspace cancelled') sheet.getRange(pos+2,13).setValue(status);
  return {ref:e.ref};
}
function driverRequestAction(ref,phone,key,confirm,verified) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    if (!/^[6-9]\d{9}$/.test(phone) || !/^[\w-]{32}$/.test(key) || hash_(key) !== props.getProperty('driver:' + phone)) throw new Error('Check your driver number and private key.');
    var sheet = ledger_(bookDb_(),false), rows = ledgerRows_(sheet);
    var index = rows.findIndex(function(row){return row[0] === ref && String(row[3]) === phone;});
    if (index < 0) throw new Error('Request unavailable for this driver.');
    var row = rows[index];
    if (row[12] === 'Confirmed') return {message:'Booking confirmed.'};
    if (row[12] !== 'Requested') throw new Error('This request cannot be confirmed.');
    var r = currentRide_(String(row[1])), seats = row[4].split(',');
    if (snapshot_(r) !== row[7] || seats.some(function(s){return r.occupied.includes(s);})) throw new Error('Seats or trip details changed. Contact the passenger.');
    if (confirm === true) {
      if (row[6] && verified !== true) throw new Error('Verify receipt of the token first.');
      sheet.getRange(index+2,13).setValue('Confirmed');
      SpreadsheetApp.flush();
      return {message:'Booking confirmed.'};
    }
    return {review:[r.from+' → '+r.to,r.day,row[8],row[9] || r.pickup,row[10],seats.join(', '),'Fare ₹'+row[5],'Token ₹'+row[6]].filter(Boolean).join('\n'),token:row[6]};
  } finally {lock.releaseLock();}
}
function driverConfirmationPage_(ref) {
  if (!/^[a-f0-9-]{36}$/.test(ref)) return HtmlService.createHtmlOutput('Invalid request link.');
  var html = `<!doctype html><html lang="en"><head><style>
    * { box-sizing:border-box } [hidden] { display:none!important }
    body { font:17px/1.45 system-ui;color:#152443;background:#eef2f8;margin:0;padding:20px }
    main { max-width:440px;margin:5vh auto;background:white;border-radius:20px;padding:clamp(20px,5vw,32px) }
    h1 { font-size:1.7rem;line-height:1.15 }
    label,input,button { display:block;width:100% }
    input,button { padding:13px;margin:7px 0 16px;border:1px solid #8494ad;border-radius:9px;font:inherit }
    input[type=checkbox] { display:inline;width:auto }
    button { border:0;background:#2149cd;color:white;font-weight:650 }
    button:disabled { opacity:.65 } pre { white-space:pre-wrap;overflow-wrap:anywhere;font:inherit }
  </style></head><body><main><small>StorePro · BookMax</small><h1>Confirm a seat request</h1>
    <form><label>Driver mobile number<input id="phone" type="tel" autocomplete="tel" required pattern="[6-9][0-9]{9}"></label>
    <label>Private driver key<input id="key" type="password" required autocomplete="current-password"></label>
    <pre id="details" role="status"></pre>
    <label id="check" hidden><input id="paid" type="checkbox"> I verified receipt of the booking token.</label>
    <button id="go">Review request</button></form></main>
    <script>
      const form = document.querySelector('form');
      const el = id => document.getElementById(id);
      let reviewed = false;
      form.oninput = event => {
        if (event.target.id === 'paid') return;
        reviewed = false;
        el('paid').required = el('paid').checked = false;
        el('details').textContent = '';
        el('check').hidden = true;
        el('go').textContent = 'Review request';
      };
      form.onsubmit = event => {
        event.preventDefault();
        el('go').disabled = true;
        el('phone').readOnly = el('key').readOnly = true;
        const unlock = () => { el('phone').readOnly = el('key').readOnly = el('go').disabled = false; };
        google.script.run.withFailureHandler(error => {
          unlock();
          el('details').textContent = error.message;
        }).withSuccessHandler(result => {
          el('details').textContent = result.review || result.message;
          if (result.review) {
            unlock();
            reviewed = true;
            el('check').hidden = !result.token;
            el('paid').required = Boolean(result.token);
            el('go').textContent = 'Confirm seats';
          } else {
            el('key').value = '';
            el('go').hidden = el('check').hidden = true;
          }
        }).driverRequestAction(${JSON.stringify(ref)},el('phone').value,el('key').value,reviewed,el('paid').checked);
      };
    </script></body></html>`;
  return HtmlService.createHtmlOutput(html).setTitle('BookMax driver confirmation').addMetaTag('viewport','width=device-width, initial-scale=1');
}
