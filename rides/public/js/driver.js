import {$, T, alertError, api, btn, closeDialog, dateLabel, dialog, direction, errorText, field, flash, h,
  icon, money, rideApiUrl, rowName, setupShell, statusText, tel, today, whatsapp} from './common.js';
import {indiaTime, MAX_ROUTE_STOPS, nextDate, seatsFor} from './domain.js';

const main = $('#main');
const errorArea = '<p class="form-error" data-error role="alert" tabindex="-1" hidden></p>';
const phoneAttrs = 'required inputmode="tel" maxlength="14" autocomplete="tel" placeholder="10-digit number"';
const draftVehicle = {name: '', type: 'Max', plate: '', layout: [2, 3, 4], fares: [350, 300, 250], advance: 0, color: '#e9edf5', bags: 1};
const fileLabels = () => ({photo: T('Profile photo', 'प्रोफ़ाइल फोटो'), licence: T('Driving licence', 'ड्राइविंग लाइसेंस'), vehicle: T('Vehicle document', 'गाड़ी का दस्तावेज़')});
let session;
let siteOwner = false;
let data;
let operatorData;
let loginMode = 'driver';
let tab = 'rides';
let active;
let selectedSeats = new Set();
let openedKey;
let busy = false;

const heading = (title, description, action = '') => `<section class="intro driver-intro"><div><h1>${title}</h1><p>${description}</p></div>${action}</section>`;
const submitButton = (label, glyph = '') => `<button class="btn primary" type="submit">${glyph ? icon(glyph, 17) : ''}${label}</button>`;
const formActions = label => `<div class="form-actions">${btn('close-dialog', T('Back', 'वापस'), '', 'secondary')}${submitButton(label, 'check')}</div>`;
const checkbox = (name, label) => `<label class="checkbox"><input name="${name}" type="checkbox" required><span>${label}</span></label>`;
const textarea = (name, label, value, maxlength, attrs = '') => `<label class="field"><span>${label}</span><textarea name="${name}" rows="3" maxlength="${maxlength}" ${attrs}>${h(value)}</textarea></label>`;

function login() {
  const operator = loginMode === 'operator';
  return `<section class="driver-signin card"><div class="driver-signin-intro">
      <span class="signin-icon">${icon(operator ? 'shield' : 'steering', 30)}</span>
      <h1>${operator ? T('Operator sign-in', 'ऑपरेटर लॉगिन') : T('Driver sign-in', 'चालक लॉगिन')}</h1>
      <p>${operator ? T('Issue driver keys and manage account access.', 'चालकों की कुंजियाँ और खातों की पहुँच सँभालें।') : T('Manage seats, fares and pickups for your own vehicles.', 'अपनी गाड़ियों की सीटें, किराए और पिकअप सँभालें।')}</p>
    </div><div class="signin-fields">
      <form data-form="login">
        ${operator ? '' : field('phone', T('Registered mobile number', 'पंजीकृत मोबाइल नंबर'), '', 'tel', phoneAttrs)}
        ${field('key', operator ? T('Private operator key', 'निजी ऑपरेटर कुंजी') : T('Private driver key', 'निजी चालक कुंजी'), '', 'password',
    'required minlength="32" maxlength="32" autocomplete="current-password" spellcheck="false" autocapitalize="off" aria-describedby="key-help"')}
        <p class="fine" id="key-help">${operator ? T('Use the operator key from service setup.', 'सेवा सेटअप की ऑपरेटर कुंजी डालें।') : T('Your BookMax operator provides your key. Ask them for a replacement if you lose it.', 'आपका BookMax ऑपरेटर कुंजी देता है। खोने पर उनसे नई कुंजी लें।')}</p>
        ${errorArea}${submitButton(operator ? T('Sign in as operator', 'ऑपरेटर लॉगिन करें') : T('Open my workspace', 'मेरा पैनल खोलें'), 'arrow')}
      </form>
      ${siteOwner && operator ? `<div class="vertical-actions">${btn('site-login', T('Continue as the private Site owner', 'निजी साइट के मालिक के रूप में जारी रखें'), 'shield', 'secondary')}</div>` : ''}
      ${btn('login-mode', operator ? T('Driver sign-in', 'चालक लॉगिन') : T('Operator access', 'ऑपरेटर एक्सेस'), 'chevron', 'quiet')}
    </div></section>`;
}

function operatorPage() {
  return `${heading(T('Driver access', 'चालक एक्सेस'), T('Add drivers and issue private keys. Drivers manage their own rides and passengers.', 'चालक जोड़ें और निजी कुंजी दें। अपनी यात्राएँ और यात्री चालक खुद सँभालते हैं।'),
    btn('logout', T('Sign out', 'लॉगआउट'), '', 'secondary'))}
    <section class="section-head"><h2>${T('Drivers', 'चालक')}</h2>${btn('add-driver', T('Add driver', 'चालक जोड़ें'), 'plus', 'primary')}</section>
    <div class="stack">${operatorData?.drivers.length ? operatorData.drivers.map(driver => `<article class="card row-card">
      <div class="section-head"><div><h3>${h(driver.name)}</h3><p>+91 ${h(driver.phone)} · ${driver.vehicles} ${T('vehicles', 'गाड़ियाँ')}</p></div>
        <span class="pill ${driver.enabled ? 'available' : 'neutral'}">${driver.enabled ? T('Enabled', 'चालू') : T('Disabled', 'बंद')}</span></div>
      <div class="action-row">${driver.enabled ? btn('rotate-key', T('Issue new key', 'नई कुंजी दें'), 'rotate', 'secondary', `data-id="${driver.id}"`) : ''}
        ${btn(driver.enabled ? 'disable-driver' : 'enable-driver', driver.enabled ? T('Disable account', 'खाता बंद करें') : T('Enable account', 'खाता चालू करें'), '', 'quiet', `data-id="${driver.id}"`)}</div></article>`).join('') :
      `<article class="card empty"><span>${icon('users', 26)}</span><h3>${T('Add your first driver', 'पहला चालक जोड़ें')}</h3><p>${T('Copy their private key once and give it to them securely. They can sign in and publish a ride from their phone.', 'निजी कुंजी कॉपी करके सुरक्षित रूप से चालक को दें। वे फोन से लॉगिन कर यात्रा प्रकाशित कर सकते हैं।')}</p></article>`}</div>`;
}

function addDriver() {
  dialog(T('Add a driver', 'चालक जोड़ें'), `<form data-form="add-driver" class="stack">
    ${field('name', T('Driver’s display name', 'दिखने वाला नाम'), '', 'text', 'required maxlength="70"')}
    ${field('phone', T('Driver’s mobile number', 'चालक का मोबाइल नंबर'), '', 'tel', phoneAttrs)}
    ${checkbox('consent', T('The driver agrees to show this name and contact on their published rides.', 'चालक प्रकाशित यात्रा में यह नाम और संपर्क दिखाने से सहमत है।'))}
    ${errorArea}${formActions(T('Create private key', 'निजी कुंजी बनाएँ'))}</form>`);
}

function driverKey(result, phone) {
  openedKey = result.key;
  dialog(T('Driver access key', 'चालक एक्सेस कुंजी'), `<p>${T('Give this key privately to the driver. Save it now. You can issue a replacement later.', 'यह कुंजी निजी रूप से चालक को दें। अभी सेव करें। बाद में नई कुंजी बनाई जा सकती है।')}</p>
    <label class="field"><span>${T('Private key', 'निजी कुंजी')}</span><input id="private-key" readonly value="${h(result.key)}"></label>
    <p class="fine">${T('In StorePro, open Shared rides → Driver sign-in. Use this key with', 'StorePro में साझा राइड → चालक लॉगिन खोलें। इस कुंजी के साथ यह नंबर डालें')} +91 ${h(phone)}.</p>
    ${btn('copy-key', T('Copy key', 'कुंजी कॉपी करें'), 'copy', 'primary')}`);
}

function workspacePage() {
  const navigation = [['rides', 'route', T('Rides', 'यात्राएँ')], ['fleet', 'van', T('Vehicles', 'गाड़ियाँ')], ['profile', 'user', T('Profile', 'प्रोफ़ाइल')]];
  return `${heading(T('Driver workspace', 'चालक पैनल'), `${T('Signed in as', 'लॉगिन नाम')} ${h(data.profile.name)}`,
    btn('logout', T('Sign out', 'लॉगआउट'), '', 'secondary'))}
    <nav class="driver-tabs" aria-label="${T('Driver sections', 'चालक अनुभाग')}">${navigation.map(([value, glyph, label]) =>
    btn('tab', label, glyph, tab === value ? 'tab-current' : 'quiet', `data-tab="${value}" aria-pressed="${tab === value}"`)).join('')}</nav>
    ${tab === 'fleet' ? fleet() : tab === 'profile' ? profile() : active ? rideWorkspace() : trips()}`;
}

function trips() {
  const upcoming = data.trips.filter(ride => ride.status === 'departed' || (ride.status === 'open' && ride.day >= today()));
  const history = data.trips.filter(ride => !upcoming.includes(ride));
  const cards = items => items.map(ride => {
    const editable = ride.status === 'open' && ride.day >= today();
    return `<article class="card row-card trip-row">
      <div class="trip-booked"><strong>${ride.booked ?? '—'}</strong><span>${T('seats booked', 'सीटें बुक')}</span></div>
      <div class="trip-itinerary"><h3>${direction(ride.from, ride.to)}</h3><p>${dateLabel(ride.day)} · ${h(ride.name)}</p>
        <div class="trip-availability"><span>${statusText(ride.status)}</span>${editable ? `<strong>${ride.free} ${T('open', 'खाली')}</strong>` : ''}</div></div>
      <div class="ride-row-actions">${editable ? btn('edit-listed-ride', T('Edit trip', 'यात्रा बदलें'), 'edit', 'secondary', `data-id="${h(ride.id)}"`) : ''}
        ${btn('manage', editable ? T('Manage seats', 'सीटें सँभालें') : T('View ride', 'यात्रा देखें'), editable ? 'seat' : 'chevron', editable ? 'primary' : 'secondary', `data-id="${h(ride.id)}"`)}</div>
    </article>`;
  }).join('');
  return `<div class="section-head"><h2>${T('Your rides', 'आपकी यात्राएँ')}</h2>${btn(data.vehicles.length ? 'add-ride' : 'add-vehicle',
    data.vehicles.length ? T('Post a ride', 'यात्रा प्रकाशित करें') : T('Add vehicle', 'गाड़ी जोड़ें'), 'plus', 'primary')}</div>
    <div class="stack">${upcoming.length ? cards(upcoming) : `<article class="card empty"><span>${icon('route', 26)}</span>
      <h3>${T('No upcoming rides', 'कोई आने वाली यात्रा नहीं')}</h3><p>${data.vehicles.length ? T('Post a date and route to accept direct bookings.', 'सीधे बुकिंग लेने के लिए तारीख और रूट प्रकाशित करें।') : T('Add your vehicle and seat fares first, then post your first ride.', 'पहले गाड़ी और सीट किराया जोड़ें, फिर पहली यात्रा प्रकाशित करें।')}</p></article>`}</div>
    ${history.length ? `<details class="history"><summary>${T('Past and cancelled rides', 'पुरानी और रद्द यात्राएँ')} (${history.length})</summary><div class="stack">${cards(history)}</div></details>` : ''}`;
}

function fleet() {
  return `<div class="section-head"><h2>${T('Your vehicles', 'आपकी गाड़ियाँ')}</h2>${btn('add-vehicle', T('Add vehicle', 'गाड़ी जोड़ें'), 'plus', 'primary')}</div>
    <div class="rides-grid">${data.vehicles.length ? data.vehicles.map(vehicle => `<article class="card row-card"><div class="section-head"><div><h3>${h(vehicle.name)}</h3>
      <p>${h(vehicle.plate)} · ${h(vehicle.type)} · ${seatsFor(vehicle.layout).length} ${T('seats', 'सीटें')}</p></div>
      ${btn('edit-vehicle', T('Edit', 'बदलें'), 'edit', 'secondary', `data-id="${vehicle.id}"`)}</div>
      <div class="fare-summary">${vehicle.fares.map((fare, row) => vehicle.layout[row] ? `<span>${rowName(row)} <strong>${money(fare)}</strong></span>` : '').join('')}</div></article>`).join('') :
      `<article class="card empty"><span>${icon('van', 25)}</span><h3>${T('Add a vehicle first', 'पहले गाड़ी जोड़ें')}</h3><p>${T('Set the permitted passenger layout and default fares by row.', 'अनुमत यात्री सीटें और पंक्ति का डिफ़ॉल्ट किराया तय करें।')}</p></article>`}</div>`;
}

function fareFields(vehicle, includeLayout) {
  return `<fieldset class="fare-fields"><legend>${T('Row fares', 'पंक्ति किराया')}</legend>
    <p class="fine">${includeLayout ? T('Enter passenger seats only. Row three can be 0. These defaults apply to new rides.', 'केवल यात्री सीटें डालें। तीसरी पंक्ति 0 हो सकती है। ये डिफ़ॉल्ट नई यात्राओं पर लागू होंगे।') : T('Existing bookings keep the fare already agreed.', 'पहले की पक्की बुकिंग का तय किराया बना रहेगा।')}</p>
    ${[0, 1, 2].filter(row => includeLayout || vehicle.layout[row]).map(row => `<div class="fare-row ${includeLayout ? 'with-layout' : ''}"><strong>${rowName(row)}</strong>
      ${includeLayout ? field(`layout${row}`, T('Seats', 'सीटें'), vehicle.layout[row], 'number', `required min="${row === 2 ? 0 : 1}" max="4"`) : ''}
      ${field(`fare${row}`, T('₹ per seat', '₹ प्रति सीट'), vehicle.fares[row], 'number', `required min="${row === 2 && includeLayout ? 0 : 1}" max="100000"`)}</div>`).join('')}
  </fieldset>`;
}

function tokenSettings(terms, includePolicy) {
  const enabled = terms.advance > 0;
  return `<label class="checkbox"><input name="requireToken" type="checkbox" aria-controls="driver-token-fields" ${enabled ? 'checked' : ''}>
    <span>${T('Require a booking token', 'बुकिंग के लिए टोकन लें')}</span></label>
    <fieldset id="driver-token-fields" class="stack token-fields" ${enabled ? '' : 'hidden disabled'}>
      <legend class="sr-only">${T('Booking token', 'बुकिंग टोकन')}</legend>
      ${field('advance', T('Token per seat (₹)', 'प्रति सीट टोकन (₹)'), terms.advance || '', 'number', 'required min="1" max="100000" step="1"')}
      <p class="fine">${T('The token counts toward the seat fare. Collect it directly after agreeing with the passenger.', 'टोकन सीट के किराए का हिस्सा है। यात्री से सहमति के बाद सीधे लें।')}</p>
      ${includePolicy ? textarea('policy', T('Token refund terms', 'टोकन वापसी की शर्तें'), terms.policy || '', 240, 'required') : ''}
    </fieldset>`;
}

function vehicleForm(id) {
  const vehicle = data.vehicles.find(vehicle => vehicle.id === id) || draftVehicle;
  dialog(id ? T('Edit vehicle', 'गाड़ी बदलें') : T('Add a vehicle', 'गाड़ी जोड़ें'), `<form class="stack" data-form="vehicle" data-id="${h(id)}">
    <div class="form-grid">${field('name', T('Vehicle model', 'गाड़ी का मॉडल'), vehicle.name, 'text', 'required maxlength="60" placeholder="Mahindra Max"')}
      ${field('plate', T('Registration number', 'पंजीकरण नंबर'), vehicle.plate, 'text', 'required maxlength="20" placeholder="UK 07 TA 0000"')}
      <label class="field"><span>${T('Vehicle type', 'गाड़ी का प्रकार')}</span><select name="type">${['Max', 'SUV', 'Car'].map((type, i) => `<option value="${type}" ${vehicle.type === type ? 'selected' : ''}>${[T('Max', 'मैक्स'), 'SUV', T('Car', 'कार')][i]}</option>`).join('')}</select></label>
    </div>${fareFields(vehicle, true)}<div class="driver-token">${tokenSettings(vehicle, false)}</div>
    <details class="optional"><summary>${T('Vehicle features', 'गाड़ी की सुविधाएँ')}</summary><div class="form-grid">
      ${field('color', T('Vehicle colour', 'गाड़ी का रंग'), vehicle.color, 'color')}
      ${field('bags', T('Bags per passenger', 'प्रति यात्री बैग'), vehicle.bags, 'number', 'required min="0" max="3"')}
      <label class="field"><span>${T('Air conditioning', 'एयर कंडीशनिंग')}</span><select name="ac"><option value="no">${T('Non-AC', 'बिना एसी')}</option><option value="yes" ${vehicle.ac ? 'selected' : ''}>${T('AC', 'एसी')}</option></select></label></div></details>
    ${errorArea}${formActions(T('Save vehicle', 'गाड़ी सेव करें'))}</form>`);
}

function rideForm(ride = null) {
  const vehicle = ride ? data.vehicles.find(vehicle => vehicle.id === ride.vehicleId) : data.vehicles[0];
  if (!vehicle) { vehicleForm(); return; }
  const hasBookings = ride && active?.seats.some(seat => seat.booked);
  const modal = dialog(ride ? T('Edit trip', 'यात्रा बदलें') : T('Post a ride', 'यात्रा प्रकाशित करें'), `<form class="stack" data-form="ride" data-id="${h(ride?.id)}">
    ${ride ? `<p class="fine">${h(vehicle.name)} · ${h(vehicle.plate)}</p>` : `<label class="field"><span>${T('Vehicle', 'गाड़ी')}</span><select name="vehicleId">${data.vehicles.map(option => `<option value="${option.id}">${h(option.name)} · ${h(option.plate)}</option>`).join('')}</select></label>`}
    ${hasBookings ? `<p class="notice">${T('Confirmed seats lock the route, pickup and travel time. You can update fares and passenger notes.', 'पक्की सीटों के कारण मार्ग, पिकअप और यात्रा का समय तय हैं। किराए और यात्री संदेश बदल सकते हैं।')}</p>` : ''}
    <div class="form-grid">${field('from', T('From town', 'किस शहर से'), ride?.from, 'text', 'required maxlength="60"')}
      ${field('to', T('To town', 'किस शहर तक'), ride?.to, 'text', 'required maxlength="60"')}</div>
    <div>${textarea('stops', T('Intermediate stops (optional)', 'बीच के ठहराव (वैकल्पिक)'), ride?.stops?.join('\n'), MAX_ROUTE_STOPS * 61,
    'aria-describedby="ride-stops-help"')}
    <p class="fine" id="ride-stops-help">${T(`Up to ${MAX_ROUTE_STOPS} stops in travel order, one per line.`, `यात्रा के क्रम में अधिकतम ${MAX_ROUTE_STOPS} ठहराव, हर पंक्ति में एक।`)}</p></div>
    ${field('pickup', T('Pickup point', 'पिकअप स्थान'), ride?.pickup, 'text', 'required maxlength="120"')}
    <div class="form-grid">${field('day', T('Travel date', 'यात्रा की तारीख'), ride?.day || today(), 'date', `required min="${today()}" max="${nextDate(180)}"`)}
      ${field('boardingAt', T('Boarding time (optional)', 'बोर्डिंग का समय (वैकल्पिक)'), ride?.boardingAt, 'time')}</div>
    <details class="optional fare-options" ${hasBookings ? 'open' : ''}><summary>${T('Seat fares', 'सीट किराया')}</summary>
      <div data-route-fares>${fareFields(ride || vehicle, false)}</div>
    </details>
    <div class="driver-token" data-route-token>${tokenSettings(ride || vehicle, true)}</div>
    <details class="optional"><summary>${T('Departure estimate and passenger note', 'प्रस्थान का अनुमान और यात्री संदेश')}</summary>
      ${field('fillRate', T('Expected seats booked per hour (optional)', 'प्रति घंटे अनुमानित सीट बुकिंग (वैकल्पिक)'), ride?.fillRate, 'number', 'min="0.5" max="60" step="0.1"')}
      ${textarea('notes', T('Note for passengers (optional)', 'यात्रियों के लिए संदेश (वैकल्पिक)'), ride?.notes, 240)}</details>
    ${errorArea}${formActions(ride ? T('Save changes', 'बदलाव सेव करें') : T('Publish ride', 'यात्रा प्रकाशित करें'))}</form>`);
  if (hasBookings) {
    const form = $('form', modal);
    for (const name of ['from', 'to', 'stops', 'pickup', 'day', 'boardingAt']) form.elements[name].readOnly = true;
  }
}

function profile() {
  const driver = data.profile;
  return `<article class="card row-card profile-card"><h2>${T('Driver profile', 'चालक प्रोफ़ाइल')}</h2>
    <form data-form="profile" class="stack">
      ${driver.photo_version ? `<img class="profile-photo" alt="${T('Your public photo', 'आपकी सार्वजनिक फोटो')}" src="${rideApiUrl(`driver/files/photo?v=${driver.photo_version}`)}" width="72" height="72">` : ''}
      <div class="form-grid">${field('name', T('Display name', 'दिखने वाला नाम'), driver.name, 'text', 'required maxlength="70"')}
      ${field('whatsapp', T('WhatsApp number shown to passengers', 'यात्रियों को दिखने वाला WhatsApp नंबर'), driver.whatsapp, 'tel', phoneAttrs)}
      ${field('age', T('Age (private)', 'आयु (निजी)'), driver.age, 'number', 'min="18" max="90"')}
      ${field('experience', T('Years of experience', 'अनुभव के वर्ष'), driver.experience, 'number', 'min="0" max="72"')}</div>
      ${textarea('bio', T('Driver notes (private)', 'चालक की जानकारी (निजी)'), driver.bio, 300)}
      <p class="fine">${T('Call and sign-in number', 'कॉल और लॉगिन नंबर')} +91 ${h(driver.phone)}.</p>${errorArea}<div>${submitButton(T('Save profile', 'प्रोफ़ाइल सेव करें'), 'check')}</div>
    </form></article>
    <article class="card row-card profile-card files"><h2>${T('Photo and documents', 'फोटो और दस्तावेज़')}</h2>
    <p>${T('Your photo can be visible on rides. Documents stay in your driver account. Uploading does not verify the driver.', 'फोटो यात्रा में दिख सकती है। दस्तावेज़ चालक खाते में रहते हैं। अपलोड करने से सत्यापन नहीं होता।')}</p>
    ${Object.entries(fileLabels()).map(([kind, label]) => {
      const hasFile = kind === 'photo' ? Boolean(driver.photo_version) : data.files.includes(kind);
      return `<div class="file-row"><div><strong>${label}</strong><small>${hasFile ? T('Uploaded', 'अपलोड हुआ') : kind === 'photo' ? T('Image', 'छवि') : T('JPG, PNG or PDF · up to 1 MB', 'JPG, PNG या PDF · 1 MB तक')}</small></div>
        <div class="action-row">${hasFile && kind !== 'photo' ? `<a class="btn quiet" href="${rideApiUrl(`driver/files/${kind}`)}" download>${icon('download', 16)}<span class="sr-only">${T('Download', 'डाउनलोड')} ${label}</span></a>` : ''}
          <label class="btn secondary file-control">${icon('upload', 16)}${hasFile ? T('Replace', 'बदलें') : T('Upload', 'अपलोड')}<span class="sr-only"> ${label}</span>
            <input type="file" class="sr-only" data-file="${kind}" accept="${kind === 'photo' ? 'image/*' : 'image/*,application/pdf'}"></label>
          ${hasFile ? btn('remove-file', `<span class="sr-only">${T('Remove', 'हटाएँ')} ${label}</span>`, 'close', 'quiet icon-button', `data-kind="${kind}"`) : ''}</div></div>`;
    }).join('')}</article>`;
}

function rideWorkspace() {
  const {trip, bookings, seats, requests = []} = active;
  const open = trip.status === 'open' && trip.day >= today();
  const ready = open && trip.day === today() && trip.free === 0 && (!trip.boardingAt || trip.boardingAt <= indiaTime());
  const enabled = [...selectedSeats].map(id => seats.find(seat => seat.seat === id)).filter(Boolean);
  const canConfirm = enabled.length > 0 && enabled.every(seat => !seat.blocked && !seat.booked);
  const canUnblock = enabled.length > 0 && enabled.every(seat => seat.blocked);
  return `${btn('back-rides', T('All rides', 'सभी यात्राएँ'), '', 'quiet')}
    <article class="card ride-work"><div class="section-head"><div><h2>${direction(trip.from, trip.to)}</h2><p>${dateLabel(trip.day)} · ${h(trip.name)} · ${statusText(trip.status)}</p></div>
    ${btn('reload-ride', T('Refresh', 'रिफ्रेश'), 'rotate', 'quiet')}</div>
    <dl class="seat-counts"><div><dt>${T('Booked', 'बुक')}</dt><dd>${seats.filter(seat => seat.booked).length}</dd></div>
      <div><dt>${T('Open', 'खाली')}</dt><dd>${trip.free}</dd></div>
      <div><dt>${T('Blocked', 'रोकी गई')}</dt><dd>${seats.filter(seat => seat.blocked).length}</dd></div></dl>
    <div class="ride-operations"><section aria-labelledby="driver-seats-label" class="driver-seats">
    <h3 id="driver-seats-label">${T('Seat map', 'सीट नक्शा')}</h3>
    <div class="seat-map manage-map"><span class="seat-title">${T('Front of vehicle', 'गाड़ी का अगला हिस्सा')}</span>
    ${[0, 1, 2].filter(row => trip.layout[row]).map(row => `<div class="map-row"><div class="row-label"><strong>${rowName(row)}</strong><span>${money(trip.fares[row])}</span></div>
      <div class="seat-line">${seats.filter(seat => seat.row_num === row).map(seat => {
        const selected = selectedSeats.has(seat.seat);
        const state = seat.booked ? T('confirmed', 'पक्की') : seat.blocked ? T('blocked', 'ब्लॉक') : T('open', 'खाली');
        return `<button type="button" class="seat ${seat.booked ? 'occupied' : seat.blocked ? 'blocked' : 'free'} ${selected ? 'picked' : ''}"
          data-action="pick-seat" data-seat="${seat.seat}" ${!open || seat.booked ? 'disabled' : ''} aria-label="${seat.seat} ${state}"
          aria-pressed="${selected}">${icon(selected ? 'check' : seat.booked ? 'ticket' : seat.blocked ? 'close' : 'seat', 20)}${seat.seat}</button>`;
      }).join('')}</div></div>`).join('')}
    </div>${open ? `<p class="seat-instructions">${T('Select open seats to book or block. Select blocked seats to reopen them.', 'बुक या रोकने के लिए खाली सीटें चुनें। खोलने के लिए रोकी गई सीटें चुनें।')}</p>` : ''}
    ${open ? `<div class="action-row seat-actions">${btn('confirm-seats', T(enabled.length === 1 ? 'Confirm 1 seat' : enabled.length ? `Confirm ${enabled.length} seats` : 'Confirm seats', `${enabled.length || ''} सीट पक्की करें`), 'check', 'primary', canConfirm ? '' : 'disabled')}
      ${btn(canUnblock ? 'unblock-seats' : 'block-seats', canUnblock ? T('Reopen seats', 'सीटें खोलें') : T('Block seats', 'सीटें रोकें'), '', 'secondary', canConfirm || canUnblock ? '' : 'disabled')}</div>` : ''}</section>
    <section class="driver-trip-info"><h3>${T('Trip details', 'यात्रा का विवरण')}</h3><dl>
      <div><dt>${T('Pickup', 'पिकअप')}</dt><dd>${h(trip.pickup)}</dd></div>
      ${trip.stops?.length ? `<div><dt>${T('Via', 'होकर')}</dt><dd>${trip.stops.map(h).join(' → ')}</dd></div>` : ''}
      <div><dt>${T('Boarding', 'बोर्डिंग')}</dt><dd>${trip.boardingAt ? h(trip.boardingAt) + ' IST' : T('When seats fill', 'सीटें भरने पर')}</dd></div>
    </dl>${open ? btn('edit-ride', T('Edit trip & fares', 'यात्रा और किराया बदलें'), 'edit', 'secondary') : ''}</section></div></article>
    ${open && requests.length ? `<section class="bookings"><h2>${T('Pending seat requests','लंबित सीट अनुरोध')}</h2>
      <div class="stack">${requests.map(request => `<article class="card row-card"><h3>${h(request.passenger)}</h3>
        <p>${h(request.seats.join(', '))} · ${money(request.fare)}</p>
        ${btn('review-request', T('Review request','अनुरोध देखें'), 'ticket', 'primary', `data-id="${h(request.ref)}"`)}</article>`).join('')}</div></section>` : ''}
    <section class="bookings"><div class="section-head"><h2>${T('Passenger bookings', 'यात्री बुकिंग')}</h2></div>
    <div class="stack">${bookings.length ? bookings.map(booking => bookingCard(booking)).join('') : `<p class="empty card">${T('Confirmed bookings will appear here.', 'पक्की बुकिंग यहाँ दिखेगी।')}</p>`}</div></section>
    <section class="card row-card trip-status"><h3>${T('Ride status', 'यात्रा स्थिति')}</h3>
      <div class="action-row">${open ? btn('depart', T('Mark departed', 'प्रस्थान दर्ज करें'), 'arrow', 'secondary', ready ? '' : 'disabled') : ''}
        ${trip.status === 'departed' ? btn('complete', T('Mark completed', 'यात्रा पूरी दर्ज करें'), 'check', 'secondary') : ''}
        ${trip.status !== 'cancelled' ? btn('cancel-ride', T('Cancel ride', 'यात्रा रद्द करें'), '', 'danger-outline') : ''}</div>
      ${open && !ready ? `<p class="fine">${T('Depart after boarding opens and all seats are filled.', 'बोर्डिंग खुलने और सीटें भरने पर प्रस्थान करें।')}</p>` : ''}</section>`;
}

function bookingCard(booking) {
  const cancelled = booking.status === 'cancelled';
  return `<article class="card row-card booking-card"><div class="section-head"><div><h3>${h(booking.passenger)}</h3>
    <p><strong>${h(booking.code)}</strong> · ${h(booking.seats.join(', '))} · ${money(booking.fare)}</p></div><span class="pill ${cancelled ? 'warning' : 'available'}">${statusText(booking.status)}</span></div>
    ${booking.advance ? `<p>${money(booking.advance)} ${T('advance recorded', 'अग्रिम दर्ज')}</p>` : ''}
    <div class="action-row">${btn('share-booking', T(cancelled ? 'Share cancellation' : 'Share booking', cancelled ? 'रद्द की सूचना दें' : 'बुकिंग साझा करें'), 'external', 'secondary', `data-id="${booking.id}"`)}
    ${booking.phone ? `<a class="btn quiet" href="${tel(booking.phone)}">${icon('phone', 15)}${T('Call passenger', 'यात्री को कॉल')}</a>` : ''}
    ${cancelled ? '' : btn('cancel-booking', T('Cancel', 'रद्द करें'), '', 'danger-outline', `data-id="${booking.id}"`)}</div></article>`;
}

function confirmForm() {
  const {trip, seats} = active;
  const selected = seats.filter(seat => selectedSeats.has(seat.seat) && !seat.booked && !seat.blocked);
  if (!selected.length || selected.length !== selectedSeats.size) return;
  const fare = selected.reduce((sum, seat) => sum + trip.fares[seat.row_num], 0);
  const advance = trip.advance * selected.length;
  dialog(T('Confirm passenger seats', 'यात्री सीटें पक्की करें'), `<form class="stack" data-form="booking" data-fare="${fare}" data-advance="${advance}">
    <div class="notice"><strong>${selected.map(seat => seat.seat).join(', ')}</strong> · ${money(fare)} ${T('total fare', 'कुल किराया')}
      ${advance ? ` · ${money(advance)} ${T('advance', 'अग्रिम')}` : ''}</div>
    ${field('passenger', T('Passenger name or initials', 'यात्री का नाम या शुरुआती अक्षर'), '', 'text', 'required maxlength="70"')}
    ${field('phone', T('Passenger mobile (optional, for changes)', 'यात्री मोबाइल (वैकल्पिक, बदलाव बताने के लिए)'), '', 'tel', 'inputmode="tel" maxlength="14"')}
    ${advance ? checkbox('verified', T('I verified that I received the full booking token directly.', 'मैंने जाँच लिया है कि मुझे पूरा बुकिंग टोकन सीधे मिल गया है।')) : ''}
    ${errorArea}${formActions(T('Confirm booking', 'बुकिंग पक्की करें'))}</form>`);
}

function shareBooking(booking) {
  const {trip} = active;
  const cancelled = booking.status === 'cancelled';
  const url = `${location.origin}/rides/#booking=${booking.id}`;
  const message = cancelled
    ? T(`Your BookMax booking ${booking.code} for ${trip.from} → ${trip.to} on ${dateLabel(trip.day)} has been cancelled. Please contact me about the refund or another ride. ${url}`,
      `${dateLabel(trip.day)} की ${trip.from} → ${trip.to} यात्रा की BookMax बुकिंग ${booking.code} रद्द हो गई है। रिफंड या दूसरी यात्रा के लिए मुझसे संपर्क करें। ${url}`)
    : T(`I confirmed your BookMax booking ${booking.code}. ${trip.from} → ${trip.to}, ${dateLabel(trip.day)}. Seats: ${booking.seats.join(', ')}. Fare: ${money(booking.fare)}. Pickup: ${trip.pickup}. Check status: ${url}`,
      `आपकी BookMax बुकिंग ${booking.code} पक्की है। ${trip.from} → ${trip.to}, ${dateLabel(trip.day)}। सीटें: ${booking.seats.join(', ')}। किराया: ${money(booking.fare)}। पिकअप: ${trip.pickup}। स्थिति: ${url}`);
  dialog(cancelled ? T('Notify the passenger', 'यात्री को बताएं') : T('Booking confirmed', 'बुकिंग पक्की है'), `<div class="section-head"><strong class="booking-code">${h(booking.code)}</strong></div>
    <p>${cancelled ? T('Contact the passenger and arrange any agreed refund directly.', 'यात्री को बताएं और तय रिफंड सीधे करें।') : T('Send this link so the passenger can check their seats and status.', 'यात्री को लिंक भेजें ताकि वे सीट और स्थिति देख सकें।')}</p>
    <label class="field share-field"><span>${T('Booking link', 'बुकिंग लिंक')}</span><input id="share-link" value="${h(url)}" readonly></label>
    <div class="action-row">${btn('copy-link', T('Copy link', 'लिंक कॉपी करें'), 'copy', 'secondary')}
    ${booking.phone ? `<a class="btn whatsapp" href="${h(whatsapp(booking.phone, message))}" target="_blank" rel="noopener noreferrer">${icon('chat', 17)}${T('Open WhatsApp', 'WhatsApp खोलें')}</a>` : ''}</div>`);
}

function confirmation(title, message, label, action, id = '', danger = false) {
  dialog(title, `<div class="stack"><p>${message}</p>${errorArea}<div class="form-actions">${btn('close-dialog', T('Back', 'वापस'), '', 'secondary')}
    ${btn(action, label, '', danger ? 'danger' : 'primary', `data-id="${id}"`)}</div></div>`);
}

function render() {
  if (!session) { main.innerHTML = login(); return; }
  if (session.role === 'operator') { main.innerHTML = operatorPage(); return; }
  if (data) main.innerHTML = workspacePage();
}

function clearPrivateState() {
  session = null;
  data = null;
  active = null;
  operatorData = null;
  openedKey = null;
  selectedSeats.clear();
  loginMode = 'driver';
  tab = 'rides';
  closeDialog();
  $('#dialog').replaceChildren();
  render();
}

async function reload() {
  if (session?.role === 'driver') data = await api('driver/workspace');
  if (session?.role === 'operator') operatorData = await api('operator/drivers');
  render();
  const ref = new URL(location.href).searchParams.get('request');
  if (ref && session?.role === 'driver') await reviewRequest(ref);
}

async function reviewRequest(ref) {
    const request = await api('driver/requests/'+encodeURIComponent(ref));
    if (request.status !== 'requested') {
      dialog(T('Booking status','बुकिंग स्थिति'), '<p>'+h(request.code)+' · '+h(statusText(request.status))+'</p>');
      return;
    }
    await manage(request.trip);
    dialog(T('Review seat request','सीट अनुरोध देखें'), `<form class="stack" data-form="requested-booking" data-ref="${h(ref)}">
      <h3>${h(active.trip.from)} → ${h(active.trip.to)}</h3><p>${dateLabel(active.trip.day)} · ${h(request.passenger)}</p>
      <p>${h(request.pickup || active.trip.pickup)} · ${h(request.note)}</p><strong>${h(request.seats.join(', '))} · ${money(request.fare)}</strong>
      ${request.advance ? checkbox('verified',T('I verified the booking token of ','मैंने टोकन जाँचा है ')+money(request.advance)) : ''}
      ${errorArea}${formActions(T('Confirm these seats','सीटें पक्की करें'))}</form>`);
}

async function manage(id) {
  active = await api(`driver/rides/${id}`);
  selectedSeats.clear();
  tab = 'rides';
  render();
}

async function run(task, control) {
  if (busy) return;
  busy = true;
  if (control) control.disabled = true;
  try { await task(); }
  catch (error) {
    if (error.status === 401 && error.message !== 'invalid_login') {
      clearPrivateState();
    }
    alertError(errorText(error), $('#dialog').open ? $('#dialog') : main);
  } finally { busy = false; if (control?.isConnected) control.disabled = false; }
}

async function doLogin(body) {
  const response = await api('auth/login', {method: 'POST', body});
  session = response.session;
  await reload();
}

async function copyValue(value, fieldId) {
  if (!value) return;
  try { await navigator.clipboard.writeText(value); flash(T('Copied', 'कॉपी हो गया')); }
  catch { const input = $(`#${fieldId}`); input?.focus(); input?.select(); }
}

const numberOrNull = value => value === '' ? null : Number(value);
const amounts = values => [0, 1, 2].map(row => Number(values[`fare${row}`] || 0));
document.addEventListener('submit', event => {
  const form = event.target;
  const kind = form.dataset.form;
  if (!kind) return;
  event.preventDefault();
  const values = Object.fromEntries(new FormData(form));
  if (kind === 'vehicle' || kind === 'ride') {
    values.advance = values.requireToken ? Number(values.advance) : 0;
    if (!values.requireToken && kind === 'ride') values.policy = '';
    delete values.requireToken;
    const fares = amounts(values).filter((fare, row) => kind === 'vehicle' ? Number(values['layout' + row]) > 0 : fare > 0);
    if (values.advance > Math.min(...fares)) {
      alertError(T('The token must fit within the lowest seat fare.', 'टोकन सबसे कम सीट किराए से अधिक नहीं हो सकता।'), form);
      form.elements.advance.focus();
      return;
    }
  }
  const {id} = form.dataset;
  run(async () => {
    if (kind === 'login') { await doLogin({mode: loginMode, key: values.key, phone: values.phone}); return; }
    if (kind === 'add-driver') {
      const result = await api('operator/drivers', {method: 'POST', body: {name: values.name, phone: values.phone, contactConsent: values.consent === 'on'}});
      driverKey(result, result.phone);
      await reload();
      return;
    }
    if (kind === 'vehicle') {
      await api(`driver/vehicles${id ? `/${id}` : ''}`, {method: id ? 'PUT' : 'POST', body: {...values, ac: values.ac === 'yes',
        bags: Number(values.bags), layout: [0, 1, 2].map(row => Number(values[`layout${row}`])), fares: amounts(values), advance: Number(values.advance)}});
      tab = 'fleet';
      closeDialog();
      await reload();
      flash(T('Vehicle saved', 'गाड़ी सेव हुई'));
      return;
    }
    if (kind === 'ride') {
      const {id: rideId} = await api(`driver/rides${id ? `/${id}` : ''}`, {method: id ? 'PUT' : 'POST', body: {...values,
        stops: values.stops.split('\n').map(stop => stop.trim()).filter(Boolean),
        fares: amounts(values), advance: Number(values.advance), fillRate: numberOrNull(values.fillRate), termsVersion: active?.trip.termsVersion}});
      closeDialog();
      await reload();
      await manage(rideId);
      flash(id ? T('Ride updated', 'यात्रा अपडेट हुई') : T('Ride published', 'यात्रा प्रकाशित हुई'));
      return;
    }
    if (kind === 'profile') {
      await api('driver/profile', {method: 'PUT', body: {...values, age: numberOrNull(values.age), experience: numberOrNull(values.experience)}});
      await reload();
      flash(T('Profile saved', 'प्रोफ़ाइल सेव हुई'));
      return;
    }
    if (kind === 'requested-booking') {
      const result = await api('driver/requests/'+encodeURIComponent(form.dataset.ref),{method:'POST',body:{verified:values.verified==='on'}});
      history.replaceState(null,'',location.pathname);
      await manage(active.trip.id);
      dialog(T('Booking status','बुकिंग स्थिति'), '<p>'+h(result.code)+' · '+h(statusText(result.status))+'</p>');
      return;
    }
    if (kind === 'booking') {
      const id = active.trip.id;
      const booking = await api(`driver/rides/${id}/confirm`, {method: 'POST', body: {passenger: values.passenger, phone: values.phone,
        seats: [...selectedSeats], termsVersion: active.trip.termsVersion, fare: Number(form.dataset.fare), advance: Number(form.dataset.advance),
        advanceVerified: values.verified === 'on'}});
      await manage(id);
      shareBooking(booking);
    }
  }, event.submitter);
});

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const {action, id, kind} = target.dataset;
  if (action === 'review-request') run(() => reviewRequest(id), target);
  if (action === 'login-mode') { loginMode = loginMode === 'driver' ? 'operator' : 'driver'; render(); }
  if (action === 'site-login') run(() => doLogin({mode: 'site'}), target);
  if (action === 'logout') run(async () => {
    await api('auth/logout', {method: 'POST'});
    clearPrivateState();
  }, target);
  if (action === 'tab') run(async () => {
    tab = target.dataset.tab;
    active = null;
    await reload();
    $(`[data-tab="${tab}"]`)?.focus({preventScroll: true});
  }, target);
  if (action === 'manage') run(() => manage(id), target);
  if (action === 'edit-listed-ride') run(async () => {
    await manage(id);
    rideForm(active.trip);
  }, target);
  if (action === 'reload-ride') run(() => manage(active.trip.id), target);
  if (action === 'back-rides') { active = null; run(reload, target); }
  if (action === 'add-driver') addDriver();
  if (action === 'copy-key') copyValue(openedKey, 'private-key');
  if (action === 'copy-link') copyValue($('#share-link')?.value, 'share-link');
  if (action === 'rotate-key') confirmation(T('Replace this driver’s key?', 'चालक की कुंजी बदलें?'),
    T('Their current key and sessions will stop working. Give the new key to the driver privately.', 'पुरानी कुंजी और सत्र बंद होंगे। नई कुंजी निजी रूप से चालक को दें।'), T('Issue new key', 'नई कुंजी दें'), 'confirm-key', id);
  if (action === 'confirm-key') run(async () => {
    const driver = operatorData.drivers.find(driver => driver.id === id);
    driverKey(await api(`operator/drivers/${id}/key`, {method: 'POST'}), driver.phone);
  }, target);
  if (action === 'disable-driver') confirmation(T('Disable this driver?', 'चालक का खाता बंद करें?'),
    T('Their sessions will end and their rides will be hidden. Existing bookings keep their status. Contact passengers if a ride will change.', 'सत्र बंद होंगे और यात्राएँ छिप जाएँगी। मौजूदा बुकिंग की स्थिति बनी रहेगी। यात्रा बदलने पर यात्रियों को बताएं।'), T('Disable', 'बंद करें'), 'confirm-disable', id, true);
  if (action === 'confirm-disable' || action === 'enable-driver') run(async () => {
    await api(`operator/drivers/${id}/${action === 'enable-driver' ? 'enable' : 'disable'}`, {method: 'POST'});
    closeDialog();
    await reload();
  }, target);
  if (action === 'add-vehicle' || action === 'edit-vehicle') vehicleForm(id);
  if (action === 'add-ride') rideForm();
  if (action === 'edit-ride') rideForm(active.trip);
  if (action === 'pick-seat') {
    const seat = target.dataset.seat;
    if (selectedSeats.has(seat)) selectedSeats.delete(seat); else selectedSeats.add(seat);
    render();
    $(`[data-seat="${seat}"]`)?.focus({preventScroll: true});
  }
  if (action === 'confirm-seats') confirmForm();
  if (action === 'share-booking') shareBooking(active.bookings.find(booking => booking.id === id));
  if (action === 'block-seats' || action === 'unblock-seats') run(async () => {
    const tripId = active.trip.id;
    await api(`driver/rides/${tripId}/seats`, {method: 'POST', body: {seats: [...selectedSeats], block: action === 'block-seats'}});
    await manage(tripId);
  }, target);
  if (action === 'cancel-booking') confirmation(T('Cancel this booking?', 'यह बुकिंग रद्द करें?'),
    T('The seats will be released. Let the passenger know and arrange any agreed refund directly.', 'सीटें खाली हो जाएँगी। यात्री को बताएं और तय रिफंड सीधे करें।'), T('Cancel booking', 'बुकिंग रद्द करें'), 'confirm-cancellation', id, true);
  if (action === 'confirm-cancellation') run(async () => {
    await api(`driver/bookings/${id}/cancel`, {method: 'POST', body: {reason: 'driver_cancelled'}});
    await manage(active.trip.id);
    shareBooking(active.bookings.find(booking => booking.id === id));
  }, target);
  if (action === 'cancel-ride') confirmation(T('Cancel the whole ride?', 'पूरी यात्रा रद्द करें?'),
    T('All its bookings will be cancelled and the listing removed. Notify each affected passenger and handle refunds directly.', 'सभी बुकिंग रद्द होंगी और लिस्टिंग हट जाएगी। हर प्रभावित यात्री को बताएं और रिफंड सीधे करें।'), T('Cancel ride', 'यात्रा रद्द करें'), 'confirm-ride-cancel', '', true);
  if (['confirm-ride-cancel', 'depart', 'complete'].includes(action)) run(async () => {
    await api(`driver/rides/${active.trip.id}/status`, {method: 'POST', body: {status: { 'confirm-ride-cancel': 'cancelled', depart: 'departed', complete: 'completed' }[action]}});
    closeDialog();
    await manage(active.trip.id);
    flash(T('Ride status updated', 'यात्रा की स्थिति अपडेट हुई'));
  }, target);
  if (action === 'remove-file') confirmation(T('Remove this file?', 'यह फ़ाइल हटाएँ?'),
    T('You can upload a replacement from your profile.', 'प्रोफ़ाइल से नई फ़ाइल डाल सकते हैं।'), T('Remove file', 'फ़ाइल हटाएँ'), 'confirm-file-delete', kind, true);
  if (action === 'confirm-file-delete') run(async () => {
    await api(`driver/files/${id}`, {method: 'DELETE'});
    closeDialog();
    await reload();
  }, target);
});

async function prepareUpload(file, kind) {
  if (kind !== 'photo' && file.type === 'application/pdf' && file.size <= 1000000) return file;
  if (!file.type.startsWith('image/') || file.size > 20000000) throw new Error('invalid_file');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, (kind === 'photo' ? 480 : 1400) / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    if (blob) return blob;
    throw new Error('invalid_file');
  } finally { URL.revokeObjectURL(url); }
}

document.addEventListener('change', event => {
  const input = event.target;
  if (input.matches('[data-form="ride"] [name="vehicleId"]')) {
    const vehicle = data.vehicles.find(vehicle => vehicle.id === input.value);
    $('[data-route-fares]', input.form).innerHTML = fareFields(vehicle, false);
    $('[data-route-token]', input.form).innerHTML = tokenSettings(vehicle, true);
  }
  if (input.name === 'requireToken') {
    const fields = $('#driver-token-fields', input.form);
    fields.disabled = fields.hidden = !input.checked;
    if (input.checked) input.form.elements.advance.focus();
  }
  if (input.matches('[data-file]') && input.files?.length) run(async () => {
    const body = await prepareUpload(input.files[0], input.dataset.file);
    await api(`driver/files/${input.dataset.file}`, {method: 'PUT', body});
    await reload();
    flash(T('File uploaded', 'फ़ाइल अपलोड हुई'));
  });
});

document.addEventListener('invalid', event => {
  const section = event.target.closest('details');
  if (section) section.open = true;
}, true);

$('#dialog').addEventListener('close', () => { openedKey = null; $('#dialog').innerHTML = ''; });
setupShell({driver: true, render});
async function loadSession() {
  try {
    const current = await api('session');
    session = current.session;
    siteOwner = current.siteOwner;
    await reload();
  } catch (error) {
    clearPrivateState();
    alertError(errorText(error), main);
  }
}
window.addEventListener('pagehide', event => { if (event.persisted) clearPrivateState(); });
window.addEventListener('pageshow', event => { if (event.persisted) loadSession(); });
await loadSession();
