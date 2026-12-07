import {$, T, api, btn, closeDialog, dateLabel, dialog, direction, errorText, h, icon, money, rowName,
  rideApiUrl, setSupport, setupShell, statusText, tel, today, whatsapp} from './common.js';
import {departureEstimate, indiaTime, routeStops, seatsFor, startingFare} from './domain.js';

const main = $('#main');
const filter = {from: '', to: '', day: ''};
const supportDefault = '9717732597';
let support = supportDefault;
let rides = [];
let loading = true;
let failed = false;
let sheetUnavailable = false;
let lastRefresh = 0;
let receiptToken = null;
let receipt = null;
let receiptError = null;
let model;
let modelRequest = 0;
let requestVersion = 0;

function options(values, current, label) {
  return `<option value="">${label}</option>${values.map(value => `<option value="${h(value)}" ${current === value ? 'selected' : ''}>${h(value)}</option>`).join('')}`;
}

function confirmationMessage(ride, seats = [], total = 0, details) {
  const request = seats.length ? T(`I’d like to request ${seats.join(', ')} (listed total ${money(total)}).`,
    `मुझे ${seats.join(', ')} सीटें चाहिए (दर्ज कुल किराया ${money(total)})।`) : T('I’d like to request a seat.', 'मुझे सीट चाहिए।');
  const message = T(`Hello ${ride.driver.name}, I found your ${ride.from} → ${ride.to} ride on BookMax for ${dateLabel(ride.day)}. ${request} Please confirm availability, fare, pickup${ride.advance ? ', advance and refund terms' : ' and booking details'}.`,
    `नमस्ते ${ride.driver.name}, BookMax पर ${dateLabel(ride.day)} की ${ride.from} → ${ride.to} यात्रा देखी। ${request} कृपया उपलब्धता, किराया, पिकअप${ride.advance ? ', अग्रिम और रिफंड की शर्तें' : ' और बुकिंग विवरण'} बताएं।`);
  if (!details) return message;
  const stops = routeStops(ride.stops, ride.from, ride.to) || [];
  const token = ride.advance * seats.length;
  return [message, token && T(`Booking token: ${money(token)} in total. Balance after token: ${money(total - token)}.`, `कुल बुकिंग टोकन: ${money(token)}। टोकन देने के बाद शेष: ${money(total - token)}।`),
    stops.length && T(`Via: ${stops.join(' → ')}`, `रास्ते में: ${stops.join(' → ')}`), T(`Passenger: ${details.name}`, `यात्री: ${details.name}`),
    details.pickup && T(`Preferred pickup: ${details.pickup}`, `पसंदीदा पिकअप: ${details.pickup}`),
    details.note && T(`Trip note: ${details.note}`, `यात्रा का संदेश: ${details.note}`)].filter(Boolean).join('\n');
}

function contactButtons(driver, text, label = T('WhatsApp driver', 'चालक को WhatsApp करें')) {
  if (!driver.phone) return '';
  return `<div class="contact-actions">
    <a class="btn whatsapp" href="${h(whatsapp(driver.whatsapp, text))}" target="_blank" rel="noopener noreferrer">${icon('chat', 18)}${label}</a>
    <a class="btn secondary" href="${tel(driver.phone)}">${icon('phone', 17)}${T('Call', 'कॉल करें')}</a></div>`;
}

function seatCounts(ride) {
  const occupied = ride.occupied.length;
  const capacity = seatsFor(ride.layout).length;
  const available = capacity - occupied;
  const hasBooked = Number.isInteger(ride.booked) && ride.booked >= 0 && ride.booked <= occupied;
  const count = hasBooked ? ride.booked : occupied;
  const status = hasBooked ? T('booked', 'बुक') : T('occupied', 'भरी हुई');
  const otherOccupied = hasBooked ? occupied - count : 0;
  const otherLabel = ride.sheetListing ? T('unavailable', 'अनुपलब्ध') : T('blocked', 'ब्लॉक');
  return `<div class="ride-seat-counts" role="group" aria-label="${T('Seat availability', 'सीटों की उपलब्धता')}">
    <span class="ride-seat-taken">${icon('seat', 17)}<span><strong>${count}</strong> ${T(`of ${capacity} seats ${status}`, `/ ${capacity} सीटें ${status}`)}</span></span>
    ${otherOccupied ? `<span>${otherOccupied} ${otherLabel}</span>` : ''}
    <span class="ride-seat-free ${available ? 'has-space' : ''}"><strong>${available}</strong> ${T('open', 'खाली')}</span>
  </div>`;
}

function timing(ride) {
  if (!ride.free) return T('Contact driver for departure', 'प्रस्थान के लिए चालक से बात करें');
  if (ride.boardingAt && (ride.day !== today() || ride.boardingAt > indiaTime())) {
    return T(`Boarding from ${ride.boardingAt} IST`, `${ride.boardingAt} बजे से बोर्डिंग`);
  }
  const estimate = ride.day === today() ? departureEstimate(ride.free, ride.fillRate) : null;
  return estimate ? T(`Est. ${estimate.low}–${estimate.high} min to fill`, `भरने में अनुमानित ${estimate.low}–${estimate.high} मिनट`) :
    T('Leaves when seats fill', 'सीटें भरने पर प्रस्थान');
}

function driverLine(driver, example) {
  const initials = driver.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('');
  const photo = /^\/api\/photo\/[A-Za-z0-9_-]{22}\?v=\d+$/.test(driver.photo || '') ? rideApiUrl(driver.photo.slice('/api/'.length)) : null;
  return `<div class="driver-line"><span class="avatar">${photo ? `<img alt="" src="${h(photo)}" loading="lazy" width="32" height="32">` : h(initials)}</span>
    <div><strong>${example ? T('Example driver', 'नमूना चालक') : h(driver.name)}</strong>
    ${driver.experience != null ? `<small>${driver.experience} ${T('years driving', 'वर्ष का अनुभव')}</small>` : ''}</div></div>`;
}

function rideRoute(ride) {
  const stops = routeStops(ride.stops, ride.from, ride.to) || [];
  return `<ol class="route-stops" role="list" aria-label="${T('Route in travel order', 'यात्रा क्रम में मार्ग')}">
    <li class="route-place route-start"><span class="route-marker" aria-hidden="true">A</span><span class="place-copy"><small>${T('From', 'कहाँ से')}</small><strong>${h(ride.from)}</strong></span></li>
    ${stops.map(stop => `<li class="route-place route-via"><span class="route-marker" aria-hidden="true"></span><span class="place-copy"><span class="sr-only">${T('Via ', 'होकर ')}</span>${h(stop)}</span></li>`).join('')}
    <li class="route-place route-end"><span class="route-marker" aria-hidden="true">B</span><span class="place-copy"><small>${T('To', 'कहाँ तक')}</small><strong>${h(ride.to)}</strong></span></li></ol>`;
}

function renderCard(ride) {
  const sample = ride.example || /^sample-/i.test(ride.id);
  const bookable = ride.free > 0 && (sample || ride.driver.phone);
  const cheapest = startingFare(ride);
  return `<article class="card ride-card">
    ${seatCounts(ride)}
    <div class="ride-top"><span class="vehicle-icon">${icon(ride.type === 'Max' ? 'van' : 'car', 23)}</span>
      <div class="vehicle-name"><h3>${h(ride.name)}</h3><small>${h(ride.type)} · ${dateLabel(ride.day)}</small></div>
      ${sample || ride.localDemo ? `<span class="pill neutral">${ride.localDemo ? T('Local demo','स्थानीय डेमो') : T('Sample', 'नमूना')}</span>` : ''}
    </div>
    <div class="ride-route">${rideRoute(ride)}</div>
    <div class="ride-meta"><span>${icon('pin', 16)}${h(ride.pickup)}</span><span>${icon('clock', 16)}${timing(ride)}</span></div>
    <div class="ride-card-driver">${driverLine(ride.driver, sample)}</div>
    <div class="ride-card-booking">
      <div class="price"><small>${T('From', 'से')}</small><strong>${money(cheapest)}</strong><small>${T('per seat', 'प्रति सीट')}</small>
        ${ride.advance ? `<small>${T('Token per seat', 'प्रति सीट टोकन')} · ${money(ride.advance)}</small>` : ''}</div>
      <div class="ride-card-actions">${btn('review-ride', T('Review ride & fare', 'यात्रा और किराया देखें'), '', 'secondary', `data-id="${h(ride.id)}" aria-haspopup="dialog"`)}
      ${bookable ? btn('ride-details', T('Book seats', 'सीटें बुक करें'), 'ticket', 'primary', `data-id="${h(ride.id)}" aria-haspopup="dialog"`) : ''}</div>
    </div>
  </article>`;
}

function bookingNotice() {
  return T('StorePro connects passengers and drivers. Contact the driver to confirm your seats, fare and refund terms before paying a token. The driver handles the booking, payment and refunds.',
    'StorePro यात्री और चालक को जोड़ता है। टोकन देने से पहले चालक से सीट, किराया और रिफंड की शर्तें पक्की करें। बुकिंग, भुगतान और रिफंड की ज़िम्मेदारी चालक की है।');
}

function reviewRide(ride) {
  const sample = ride.example || /^sample-/i.test(ride.id);
  const fares = ride.layout.map((count, row) => count ? `<div><dt>${rowName(row)}</dt><dd>${money(ride.fares[row])}</dd></div>` : '').join('');
  dialog(T('Review ride & fare', 'यात्रा और किराया देखें'), `${seatCounts(ride)}
    <div class="fare-review"><section><h3>${h(ride.name)}</h3><p>${dateLabel(ride.day)} · ${timing(ride)}</p>
      ${rideRoute(ride)}<p><strong>${T('Pickup', 'पिकअप')}</strong> · ${h(ride.pickup)}</p></section>
      <section><h3>${T('Fare per seat', 'प्रति सीट किराया')}</h3><dl class="review-fares">${fares}
        <div><dt>${T('Booking token per seat', 'प्रति सीट बुकिंग टोकन')}</dt><dd>${money(ride.advance)}</dd></div></dl>
        ${ride.policy ? `<p>${h(ride.policy)}</p>` : ''}
        ${sample ? `<p class="fine">${T('Sample ride · Try the booking preview.', 'नमूना यात्रा · बुकिंग का पूर्वावलोकन करें।')}</p>` : ''}
      </section></div><p class="booking-notice">${bookingNotice()}</p>
    ${ride.free && (sample || ride.driver.phone) ? `<footer class="ride-booking-footer"><strong>${T('From', 'शुरुआती किराया')} ${money(startingFare(ride))}</strong>${btn('ride-details', T('Book seats', 'सीटें बुक करें'), 'ticket', 'primary', `data-id="${h(ride.id)}"`)}</footer>` : ''}`, 'ride-dialog');
}

function passengerSeat(ride, seat) {
  if (ride.bookedSeats?.includes(seat.id)) {
    return `<button type="button" class="seat occupied booked-seat" disabled aria-label="${seat.id} ${T('booked','बुक')}">${icon('ticket',18)}${seat.id}<small>${T('Booked','बुक')}</small></button>`;
  }
  if (ride.occupied.includes(seat.id)) {
    return `<button type="button" class="seat occupied" disabled aria-label="${seat.id} ${T('unavailable', 'उपलब्ध नहीं')}">${icon('close', 18)}${seat.id}</button>`;
  }
  const fare = money(ride.fares[seat.row]);
  return `<button type="button" class="seat free" data-passenger-seat="${seat.id}" aria-pressed="false" aria-label="${T(`Seat ${seat.id}, ${fare}`, `सीट ${seat.id}, ${fare}`)}">
    <span class="seat-open-icon">${icon('seat', 18)}</span><span class="seat-selected-icon">${icon('check', 18)}</span>${seat.id}</button>`;
}

function rideRequest(sample) {
  return `<form class="ride-request" aria-labelledby="ride-request-title" hidden>
    <h3 id="ride-request-title" tabindex="-1">${T('Passenger details', 'यात्री की जानकारी')}</h3>
    <p class="fine">${sample ? T('Try the booking flow with a sample ride.', 'नमूना यात्रा पर बुकिंग आज़माएँ।') : T('The driver confirms your seats and pickup after you send the request.', 'अनुरोध भेजने के बाद चालक सीट और पिकअप की पुष्टि करेगा।')}</p>
    <label class="field"><span>${T('Passenger name', 'यात्री का नाम')}</span><input name="passengerName" autocomplete="name" maxlength="70" required></label>
    <label class="field"><span>${T('Preferred pickup (optional)', 'पसंदीदा पिकअप (वैकल्पिक)')}</span><input name="preferredPickup" maxlength="120" placeholder="${T('Landmark or meeting point', 'पहचान का स्थान या मिलने की जगह')}"></label>
    <label class="field"><span>${T('Trip note (optional)', 'यात्रा का संदेश (वैकल्पिक)')}</span><textarea name="tripNote" maxlength="240" rows="2" placeholder="${T('For example, one large bag', 'उदाहरण के लिए, एक बड़ा बैग')}"></textarea></label>
    <button class="btn primary" type="submit">${icon('ticket', 18)}${T('Review booking', 'बुकिंग की जाँच करें')}</button>
    <section class="ride-request-preview" hidden aria-labelledby="ride-preview-title">
      <h4 id="ride-preview-title" tabindex="-1">${T('Your booking review', 'आपकी बुकिंग का सारांश')}</h4>
      <dl class="review-fares booking-fare-review"></dl>
      <p class="ride-draft-message"></p>
      <p class="fine">${sample ? T('This saves a test reference with fictional passenger details.','इससे नमूना यात्री की टेस्ट बुकिंग सेव होगी।') : T('Booking saves your name, selected seats, pickup and note in the private booking record for the driver.','बुकिंग करने पर आपका नाम, सीटें, पिकअप और संदेश चालक के निजी बुकिंग रिकॉर्ड में सेव होंगे।')}</p>
      <p class="booking-notice">${bookingNotice()}</p>
      <button type="button" class="btn primary book-reviewed">${icon('ticket', 18)}${sample ? T('Book a test seat request','टेस्ट बुकिंग करें') : T('Book · request these seats','बुक करें · सीट का अनुरोध भेजें')}</button>
      <p class="booking-result" role="status"></p>
      <a hidden class="btn whatsapp ride-seat-request" target="_blank" rel="noopener noreferrer">${icon('chat',18)}${T('Notify driver on WhatsApp','चालक को WhatsApp पर भेजें')}</a>
    </section>
  </form>`;
}

function bindRideRequest(element, ride, seats) {
  const panel = $('.seat-panel', element);
  const summary = $('.ride-selection-summary', element);
  const form = $('.ride-request', element);
  const next = $('.book-next', element);
  const back = $('.book-back', element);
  const seatError = $('.seat-choice-error', panel);
  const selected = new Set();
  const chosenSeats = () => seats.filter(seat => selected.has(seat.id));
  const fareTotal = chosen => chosen.reduce((sum, seat) => sum + ride.fares[seat.row], 0);
  const preview = form?.querySelector('.ride-request-preview');
  const requestLink = preview?.querySelector('.ride-seat-request');
  const book = preview?.querySelector('.book-reviewed');
  const result = preview?.querySelector('.booking-result');
  let reference = crypto.randomUUID();
  let draft = '';
  book?.addEventListener('click', async () => {
    const ref = reference;
    const chosen = chosenSeats(), total = fareTotal(chosen);
    book.disabled = true;
    result.textContent = T('Saving request…','अनुरोध सेव हो रहा है…');
    try {
      const saved = await api('requests',{method:'POST',body:{ref,ride:ride.id,sheet:!!ride.sheetListing,
        seats:chosen.map(s=>s.id),name:form.elements.passengerName.value.trim(),pickup:form.elements.preferredPickup.value.trim(),
        note:form.elements.tripNote.value.trim(),fare:total,token:ride.advance*chosen.length,day:ride.day,policy:ride.policy,
        route:[ride.from,ride.to,ride.stops,ride.pickup],version:ride.termsVersion}});
      if (reference !== ref) return;
      book.hidden = true;
      summary.textContent = chosen.map(seat => seat.id).join(', ') + ' · ' +
        (saved.sample ? T('Test request saved','टेस्ट अनुरोध सेव हुआ') : T('Requested · awaiting driver confirmation','अनुरोध भेजा · चालक की पुष्टि बाकी'));
      result.textContent = (saved.sample ? T('Test request saved. No driver will be contacted.','टेस्ट अनुरोध सेव हुआ।') :
        T('Request saved. Send it to the driver to confirm your seats.','अनुरोध सेव हुआ। सीट पुष्टि के लिए चालक को भेजें।')) + ' · ' + saved.ref;
      if (!saved.sample) {
        const url = saved.driverUrl || new URL('/rides/driver/?request='+encodeURIComponent(saved.ref),location.origin).href;
        if (!saved.driverUrl && ['127.0.0.1','localhost','[::1]'].includes(location.hostname)) {
          result.textContent = T('Request saved. This workspace runs on this computer. Open driver confirmation here to test it. A public workspace URL is required for another phone.','अनुरोध सेव हुआ। चालक की पुष्टि इसी कंप्यूटर पर जाँचें। दूसरे फोन के लिए पब्लिक लिंक चाहिए।')+' · '+saved.ref;
          requestLink.textContent = T('Open driver confirmation','चालक पुष्टि खोलें');
          requestLink.href = url;
        } else {
          requestLink.href = whatsapp(ride.driver.whatsapp || ride.driver.phone,draft+'\nDriver confirmation: '+url);
        }
        requestLink.hidden = false;
        requestLink.focus();
      }
    } catch (error) {
      if (reference === ref) {
        book.disabled = false;
        result.textContent = error.message === 'tracking_unavailable' ? T('Tracking is unavailable. Retry after the booking service is connected.','बुकिंग सेवा उपलब्ध होने पर फिर प्रयास करें।') :
          error.status === 409 && ride.sheetListing ? error.message : errorText(error);
      }
    }
  });
  function clearPreview() {
    if (!preview) return;
    preview.hidden = true;
    requestLink.removeAttribute('href');
    requestLink.hidden = true;
    requestLink.textContent = T('Notify driver on WhatsApp','चालक को WhatsApp पर भेजें');
    reference = crypto.randomUUID();
    result.textContent = '';
    book.hidden = false;
    book.disabled = false;
  }
  function focusSeats() {
    const seat = $('[aria-pressed="true"]', panel) || $('[data-passenger-seat]', panel);
    (seat || $('#ride-seats-title', panel)).focus();
  }
  next?.addEventListener('click', () => {
    if (!selected.size) {
      seatError.hidden = false;
      focusSeats();
      return;
    }
    panel.hidden = true;
    form.hidden = false;
    next.hidden = true;
    back.hidden = false;
    $('#ride-request-title', form).focus();
  });
  back?.addEventListener('click', () => {
    panel.hidden = false;
    form.hidden = true;
    next.hidden = false;
    back.hidden = true;
    focusSeats();
  });
  panel.addEventListener('click', event => {
    const button = event.target.closest('[data-passenger-seat]');
    if (!button) return;
    const id = button.dataset.passengerSeat;
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    button.setAttribute('aria-pressed', String(selected.has(id)));
    seatError.hidden = true;

    const chosen = chosenSeats();
    const labels = chosen.map(seat => seat.id);
    const total = fareTotal(chosen);
    summary.textContent = chosen.length ? T(`${labels.join(', ')} · Total fare ${money(total)}`, `${labels.join(', ')} · कुल किराया ${money(total)}`) :
      T('Select available seats to see the total fare.', 'कुल किराया देखने के लिए खाली सीटें चुनें।');
    clearPreview();
  });
  if (!form) return;
  const name = form.elements.passengerName;
  form.addEventListener('input', () => {
    name.setCustomValidity('');
    clearPreview();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const chosen = chosenSeats();
    if (!chosen.length) {
      back.click();
      seatError.hidden = false;
      return;
    }
    if (!name.value.trim()) {
      name.setCustomValidity(T('Enter your name.', 'अपना नाम दर्ज करें।'));
      name.reportValidity();
      return;
    }
    const total = fareTotal(chosen);
    const token = ride.advance * chosen.length;
    $('.booking-fare-review', preview).innerHTML = `<div><dt>${T('Total seat fare', 'कुल सीट किराया')}</dt><dd>${money(total)}</dd></div>
      <div><dt>${T('Booking token', 'बुकिंग टोकन')}</dt><dd>${money(token)}</dd></div>
      <div><dt>${T('Balance after token', 'टोकन के बाद शेष')}</dt><dd>${money(total-token)}</dd></div>
      ${token ? `<div><dt>${T('Refund terms', 'रिफंड की शर्तें')}</dt><dd>${h(ride.policy)}</dd></div>` : ''}`;
    draft = confirmationMessage(ride, chosen.map(seat => seat.id), total, {
      name: name.value.trim(), pickup: form.elements.preferredPickup.value.trim(), note: form.elements.tripNote.value.trim(),
    });
    $('.ride-draft-message', preview).textContent = draft;

    preview.hidden = false;
    $('#ride-preview-title', preview).focus();
  });
}

function rideDetails(ride) {
  modelRequest += 1;
  model?.dispose();
  model = null;
  const layout = [0, 1, 2].filter(row => ride.layout[row]);
  const seats = seatsFor(ride.layout);
  const sample = ride.example || /^sample-/i.test(ride.id);
  const bookable = ride.free > 0 && (sample || ride.driver.phone);
  const estimate = ride.day === today() && (!ride.boardingAt || ride.boardingAt <= indiaTime()) ? departureEstimate(ride.free, ride.fillRate) : null;
  const formattedTime = ride.updatedAt ? new Date(ride.updatedAt).toLocaleTimeString(T('en-IN', 'hi-IN'), {hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'}) : '';
  const element = dialog(direction(ride.from, ride.to), `${seatCounts(ride)}<div class="dialog-ride-head"><span class="vehicle-icon">${icon(ride.type === 'Max' ? 'van' : 'car', 25)}</span>
    <div><strong>${h(ride.name)}${ride.plate ? ` · ${h(ride.plate)}` : ''}</strong>
    <p>${dateLabel(ride.day)} · ${T(ride.ac ? 'AC' : 'Non-AC', ride.ac ? 'एसी' : 'बिना एसी')} · ${ride.bags} ${T('bag(s) per passenger', 'बैग प्रति यात्री')}</p></div></div>
    <div class="ride-detail-grid">
    <div class="ride-booking-panel">
    <section class="seat-panel" aria-labelledby="ride-seats-title">
    <h3 id="ride-seats-title" tabindex="-1">${bookable ? T('Choose your seats', 'अपनी सीटें चुनें') : T('Seats & fares', 'सीटें और किराया')}</h3>
    <p class="seat-choice-error ride-request-error" role="alert" hidden>${T('Choose at least one available seat to continue.', 'आगे बढ़ने के लिए कम से कम एक खाली सीट चुनें।')}</p>
    <div class="seat-map"><div class="seat-title"><span>${T('Front of vehicle', 'गाड़ी का अगला हिस्सा')}</span>
      <span class="ride-wheel">${icon('steering', 15)}${T('Driver', 'चालक')}</span></div>
    ${layout.map(row => `<div class="map-row"><div class="row-label"><strong>${rowName(row)}</strong><span>${money(ride.fares[row])}</span></div>
      <div class="seat-line">${seats.filter(seat => seat.row === row).map(seat => passengerSeat(ride, seat)).join('')}</div></div>`).join('')}</div>
    <div class="seat-legend"><span>${icon('seat', 15)}${T('Available', 'खाली')}</span><span>${icon('check', 15)}${T('Selected', 'चुनी गई')}</span><span>${icon('close', 15)}${T('Unavailable', 'उपलब्ध नहीं')}</span></div>
    ${btn('show-model', T('View 3D vehicle', '3D गाड़ी देखें'), 'car', 'secondary model-trigger', `data-id="${h(ride.id)}" aria-controls="model-panel" aria-expanded="false"`)}
    <div id="model-panel" hidden></div></section>
    ${bookable ? rideRequest(sample) : ''}</div>
    <section class="ride-trip-panel" aria-labelledby="ride-trip-title"><h3 id="ride-trip-title">${T('Route & pickup', 'मार्ग और पिकअप')}</h3>
    ${rideRoute(ride)}
    <dl class="detail-list"><div><dt>${icon('pin', 16)}${T('Pickup', 'पिकअप')}</dt><dd>${h(ride.pickup)}</dd></div>
    <div><dt>${icon('clock', 16)}${T('Departure', 'प्रस्थान')}</dt><dd>${timing(ride)}${estimate ? ` ${T(`· ${estimate.chance}% estimated chance of filling within an hour`, `· एक घंटे में भरने की ${estimate.chance}% अनुमानित संभावना`)}` : ''}</dd></div>
    <div><dt>${icon('wallet', 16)}${T('Booking token', 'बुकिंग टोकन')}</dt><dd>${ride.advance ? `${money(ride.advance)} ${T('per seat, paid directly to driver', 'प्रति सीट, सीधे चालक को')}` : T('No token required', 'टोकन की ज़रूरत नहीं')}</dd></div>
    ${ride.policy ? `<div><dt>${T('Driver’s refund terms', 'चालक की रिफंड शर्तें')}</dt><dd>${ride.example ? T('Example only. Ask your actual driver.', 'केवल नमूना। अपने असली चालक से पूछें।') : h(ride.policy)}</dd></div>` : ''}
    ${ride.notes ? `<div><dt>${T('Note from driver', 'चालक का संदेश')}</dt><dd>${h(ride.notes)}</dd></div>` : ''}</dl>
    ${formattedTime ? `<p class="fine">${T('Availability updated', 'सीट अपडेट')} ${h(formattedTime)} IST. ${T('Times are estimates. Confirm with the driver before travelling.', 'समय अनुमानित है। यात्रा से पहले चालक से बात करें।')}</p>` : ''}
    ${!sample && !ride.localDemo && ride.free && ride.driver.phone ? `<a class="btn quiet ride-call" href="${tel(ride.driver.phone)}">${icon('phone', 17)}${T('Call driver', 'चालक को कॉल करें')}</a>` : ''}
    ${!sample && !ride.localDemo && !ride.free ? contactButtons(ride.driver, confirmationMessage(ride)) : ''}
    </section></div>
    ${ride.free ? `<footer class="ride-booking-footer"><div class="ride-selection-summary" role="status">${T('Select available seats', 'खाली सीटें चुनें')}</div>
      ${bookable ? `<button class="btn primary book-next" type="button">${T('Continue', 'आगे बढ़ें')}${icon('chevron', 17)}</button>
      <button class="btn secondary book-back" type="button" hidden>${T('Change seats', 'सीटें बदलें')}</button>` : ''}</footer>` : ''}`, 'ride-dialog');
  bindRideRequest(element, ride, seats);
  $('#ride-seats-title', element).focus({preventScroll: true});
}

async function showModel(ride) {
  const panel = $('#model-panel');
  panel.hidden = false;
  $('.model-trigger').setAttribute('aria-expanded', 'true');
  panel.innerHTML = `<p class="loading">${T('Loading vehicle preview…', 'गाड़ी का मॉडल लोड हो रहा है…')}</p>`;
  const version = ++modelRequest;
  try {
    const {mountVehicle} = await import('./vehicle.js');
    if (!panel.isConnected || version !== modelRequest) return;
    panel.innerHTML = `<div class="model-canvas"></div><div class="model-controls">
      ${btn('turn-left', '↶', '', 'quiet', `aria-label="${T('Rotate left', 'बाएँ घुमाएँ')}"`)}
      ${btn('cutaway', T('Open roof', 'छत हटाएँ'), 'eye', 'secondary')}
      ${btn('turn-right', '↷', '', 'quiet', `aria-label="${T('Rotate right', 'दाएँ घुमाएँ')}"`)}
      </div><p class="fine">${T('Illustrative model. Drag to rotate.', 'सांकेतिक मॉडल। घुमाने के लिए खींचें।')}</p>`;
    const scene = $('.model-canvas', panel);
    model?.dispose();
    model = mountVehicle(scene, {color: ride.color, type: ride.type === 'Car' ? 'Sedan' : ride.type, layout: ride.layout, taken: ride.occupied});
    if (scene.dataset.fallback) $('.model-controls', panel).hidden = true;
  } catch {
    if (panel.isConnected) panel.innerHTML = `<p class="fine">${T('3D preview unavailable on this device.', 'इस डिवाइस पर 3D मॉडल उपलब्ध नहीं है।')}</p>`;
  }
}

function rideResults() {
  const host = $('#ride-results');
  if (!host) return;
  if (loading) { host.innerHTML = `<p class="loading" role="status">${T('Loading driver listings…', 'चालक लिस्टिंग लोड हो रही है…')}</p>`; return; }
  if (failed) {
    host.innerHTML = `<div class="empty card"><span>${icon('alert', 23)}</span><h3>${T('Live seats are unavailable', 'अभी सीट की जानकारी उपलब्ध नहीं है')}</h3>
      <p>${T('Could not load the ride listings. Please try again.', 'यात्राएँ लोड नहीं हो पाईं। फिर कोशिश करें।')}</p>${btn('refresh', T('Try again', 'फिर कोशिश करें'), 'rotate', 'primary')}</div>`;
    return;
  }
  const matched = rides.filter(ride => (!filter.from || filter.from === ride.from) && (!filter.to || filter.to === ride.to) && (!filter.day || filter.day === ride.day));
  if (matched.length) { host.innerHTML = `<div class="rides-grid">${matched.map(renderCard).join('')}</div>`; return; }
  host.innerHTML = `<div class="empty card"><span>${icon('van', 24)}</span><h3>${rides.length ? T('No matches for these filters', 'इन फ़िल्टर पर कोई यात्रा नहीं') : T('No rides published yet', 'अभी कोई यात्रा प्रकाशित नहीं है')}</h3>
    <p>${rides.length ? T('Try another date or town.', 'कोई दूसरी तारीख या शहर चुनें।') : T('New rides will appear here after drivers publish them.', 'चालक प्रकाशित करेंगे तो नई यात्राएँ यहाँ दिखेंगी।')}</p>
    ${rides.length ? btn('clear-filters', T('Clear filters', 'फ़िल्टर हटाएँ'), 'rotate', 'secondary') : `<a class="btn secondary" href="${tel(support)}">${icon('phone', 17)}${T('Contact BookMax', 'BookMax से संपर्क')}</a>`}</div>`;
}

function renderBrowse() {
  const from = [...new Set(rides.map(ride => ride.from))].sort();
  const to = [...new Set(rides.map(ride => ride.to))].sort();
  main.innerHTML = `<section class="intro rides-intro"><div><h1>${T('Find a shared ride', 'साझा राइड खोजें')}</h1>
    <p>${T('See open seats and fares. Book directly with your driver.', 'खाली सीटें और किराया देखें। सीधे चालक से बुक करें।')}</p></div>
    <div class="route-art" aria-hidden="true"><span class="art-start"></span><span class="art-car">${icon('car', 38)}</span><span class="art-end">${icon('pin', 24)}</span></div></section>
    <section class="filters card" aria-label="${T('Filter rides', 'यात्रा फ़िल्टर')}" ${!rides.length ? 'hidden' : ''}>
      <label class="field"><span>${icon('route', 16)}${T('From', 'कहाँ से')}</span><select name="from">${options(from, filter.from, T('Any town', 'कोई भी शहर'))}</select></label>
      <label class="field"><span>${icon('pin', 16)}${T('To', 'कहाँ तक')}</span><select name="to">${options(to, filter.to, T('Any town', 'कोई भी शहर'))}</select></label>
      <label class="field date-filter"><span>${icon('calendar', 16)}${T('Travel date', 'यात्रा की तारीख')}</span><select name="day">
        ${options([...new Set(rides.map(ride => ride.day))].sort(), filter.day, T('Any date', 'कोई भी तारीख')).replace(/>(\d{4}-\d{2}-\d{2})</g, (_, day) => `>${dateLabel(day)}<`)}</select></label>
    </section>
    <section class="results" aria-label="${T('Available rides', 'उपलब्ध यात्राएँ')}">
      <div class="section-head"><h2>${T('Driver listings', 'चालक लिस्टिंग')}</h2>
      ${btn('refresh', T('Refresh', 'रिफ्रेश'), 'rotate', 'quiet refresh', loading ? 'disabled' : '')}</div>
      ${sheetUnavailable && !failed && !loading ? `<p class="notice" role="status">${T('Sheet listings are temporarily unavailable. Refresh to check again.', 'शीट की यात्राएँ अभी उपलब्ध नहीं हैं। फिर जाँचने के लिए रिफ्रेश करें।')}</p>` : ''}
      <div id="ride-results"></div>
    </section>
    <aside class="safe-pay"><span>${icon('shield', 21)}</span><div><strong>${T('Agree before you pay', 'भुगतान से पहले तय करें')}</strong>
      <p>${bookingNotice()}</p></div></aside>`;
  rideResults();
}

function renderReceipt() {
  if (!receipt && !receiptError) {
    main.innerHTML = `<div class="intro"><h1>${T('Booking status', 'बुकिंग की स्थिति')}</h1></div><p class="loading" role="status">${T('Checking with BookMax…', 'BookMax से जाँच जारी है…')}</p>`;
    return;
  }
  if (!receipt) {
    main.innerHTML = `<section class="intro"><h1>${T('Booking status', 'बुकिंग की स्थिति')}</h1></section><div class="card empty"><p>${errorText(receiptError)}</p>
      ${btn('refresh-receipt', T('Check again', 'फिर जाँचें'), 'rotate', 'primary')}</div>`;
    return;
  }
  const b = receipt;
  const status = b.status === 'confirmed' && b.tripStatus !== 'open' ? b.tripStatus : b.status;
  main.innerHTML = `<section class="intro"><h1>${T('Booking status', 'बुकिंग की स्थिति')}</h1></section>
    <article class="card receipt"><div class="section-head"><span class="booking-code">${h(b.code)}</span><span class="pill ${status === 'cancelled' ? 'warning' : 'available'}">${statusText(status)}</span></div>
    <h2>${direction(b.from, b.to)}</h2><p>${dateLabel(b.day)} · ${h(b.vehicle)} · ${h(b.plate)}</p>
    ${b.stops?.length ? rideRoute(b) : ''}
    <dl class="detail-list"><div><dt>${T('Seats', 'सीटें')}</dt><dd>${h(b.seats.join(', '))}</dd></div>
    <div><dt>${T('Pickup', 'पिकअप')}</dt><dd>${h(b.pickup)}${b.boardingAt ? ` · ${h(b.boardingAt)} IST` : ''}</dd></div>
    <div><dt>${T('Driver', 'चालक')}</dt><dd>${h(b.driver.name)}</dd></div>
    <div><dt>${T('Agreed fare', 'तय किराया')}</dt><dd>${money(b.fare)}${b.advance ? ` · ${money(b.advance)} ${T('advance recorded by the driver', 'अग्रिम चालक ने दर्ज किया')}` : ''}</dd></div></dl>
    ${status === 'cancelled' ? `<p class="notice">${T('Contact the driver about any refund or alternative ride.', 'रिफंड या दूसरी यात्रा के लिए चालक से बात करें।')}</p>` : ''}
    ${contactButtons(b.driver, T(`Hello, I’m checking on BookMax booking ${b.code}.`, `नमस्ते, BookMax बुकिंग ${b.code} की जानकारी चाहिए।`))}
    ${btn('refresh-receipt', T('Refresh status', 'स्थिति रिफ्रेश करें'), 'rotate', 'quiet')}</article>`;
}

function render() { if (receiptToken) renderReceipt(); else renderBrowse(); }

async function loadRides() {
  const version = ++requestVersion;
  try {
    const data = await api('listings');
    if (version !== requestVersion) return;
    support = data.support;
    setSupport(support);
    rides = data.rides;
    sheetUnavailable = data.sheetUnavailable === true;
    failed = false;
  } catch {
    if (version !== requestVersion) return;
    failed = true;
    rides = [];
  }
  loading = false;
  lastRefresh = Date.now();
  if (!receiptToken) {
    renderBrowse();
    const link = new URL(location.href);
    if (!failed && link.searchParams.has('ride')) {
      const ride = rides.find(item => item.id === link.searchParams.get('ride'));
      const book = link.searchParams.get('view') === 'book';
      link.searchParams.delete('ride');
      link.searchParams.delete('view');
      history.replaceState(null, '', link);
      if (!ride) dialog(T('Ride unavailable', 'यात्रा अनुपलब्ध है'), `<p>${T('This ride is no longer listed. Browse the current rides for another departure.', 'यह यात्रा अब उपलब्ध नहीं है। दूसरी यात्रा चुनें।')}</p>`);
      else if (book && ride.free > 0) rideDetails(ride);
      else reviewRide(ride);
    }
  }
}

async function loadReceipt() {
  const token = receiptToken;
  if (!token) return;
  try {
    const payload = await api('receipt', {method: 'POST', body: {token}});
    if (receiptToken !== token) return;
    receipt = payload;
    receiptError = null;
  } catch (error) {
    if (receiptToken !== token) return;
    receipt = null;
    receiptError = error;
  }
  lastRefresh = Date.now();
  renderReceipt();
}

function handleLink() {
  const token = location.hash.startsWith('#booking=') ? location.hash.slice(9) : null;
  if (token === receiptToken) return;
  receiptToken = token;
  receipt = null;
  receiptError = null;
  closeDialog();
  render();
  if (token) loadReceipt();
  else loadRides();
}

setupShell({render});
if (location.hash.startsWith('#booking=')) handleLink(); else loadRides();
window.addEventListener('hashchange', handleLink);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 15000) return;
  if (receiptToken) loadReceipt(); else if (!$('#dialog').open) loadRides();
});
window.addEventListener('online', () => { if (receiptToken) loadReceipt(); else loadRides(); });
window.addEventListener('offline', () => {
  failed = true;
  receipt = null;
  receiptError = new Error('service_unavailable');
  if (!receiptToken) { rides = []; }
  closeDialog();
  render();
});
$('#dialog').addEventListener('close', () => { modelRequest += 1; model?.dispose(); model = null; });
document.addEventListener('change', event => {
  const input = event.target;
  if (!input.closest('.filters')) return;
  filter[input.name] = input.value;
  rideResults();
});
document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action, id} = button.dataset;
  if (action === 'refresh') { loading = true; renderBrowse(); loadRides(); }
  if (action === 'refresh-receipt') loadReceipt();
  if (action === 'clear-filters') { Object.assign(filter, {from: '', to: '', day: ''}); renderBrowse(); }
  if (action === 'ride-details' || action === 'review-ride') {
    const ride = rides.find(item => item.id === id);
    if (ride) (action === 'review-ride' ? reviewRide : rideDetails)(ride);
  }
  if (action === 'show-model') { const ride = rides.find(ride => ride.id === id); if (ride) showModel(ride); }
  if (action === 'turn-left' || action === 'turn-right') model?.rotate(action === 'turn-left' ? -0.4 : 0.4);
  if (action === 'cutaway') {
    const interior = model?.cutaway();
    button.textContent = interior ? T('Close roof', 'छत लगाएँ') : T('Open roof', 'छत हटाएँ');
  }
});
