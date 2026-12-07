import {icon} from './icons.js';
import {indiaDate, phoneNumber, rideApiUrl} from './domain.js';
import {policyContents} from './terms.js';

export {icon};
export const $ = (selector, root = document) => root.querySelector(selector);
export const h = input => String(input ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

function saved(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}
function remember(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Optional appearance preferences. */ }
}

const themes = ['blue', 'orange', 'storepro'];
export let language = saved('bookmax-language', 'en') === 'hi' ? 'hi' : 'en';
let theme = saved('bookmax-theme', 'blue');
if (!themes.includes(theme)) theme = 'blue';
export const T = (en, hi) => language === 'hi' ? hi : en;
export const money = amount => `₹${Number(amount).toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}`;
export const rowName = row => [T('Front', 'पहली पंक्ति'), T('Middle', 'दूसरी पंक्ति'), T('Back', 'तीसरी पंक्ति')][row];
export const tel = number => `tel:+91${phoneNumber(number) || '9717732597'}`;
export const whatsapp = (number, message) => `https://wa.me/91${phoneNumber(number) || '9717732597'}?text=${encodeURIComponent(message)}`;
export const dateLabel = day => new Intl.DateTimeFormat(T('en-IN', 'hi-IN'), {weekday: 'short', day: 'numeric', month: 'short',
  timeZone: 'Asia/Kolkata'}).format(new Date(`${day}T12:00:00+05:30`));
export const statusText = status => ({open: T('Taking bookings', 'बुकिंग खुली'), departed: T('Departed', 'रवाना'),
  completed: T('Completed', 'पूरी हुई'), cancelled: T('Cancelled', 'रद्द'), confirmed: T('Confirmed by driver', 'चालक ने पुष्टि की')})[status] ?? '';
export const btn = (action, label, glyph = '', kind = 'secondary', attrs = '') =>
  `<button type="button" class="btn ${kind}" data-action="${action}" ${attrs}>${glyph ? icon(glyph, 17) : ''}${label}</button>`;
export const direction = (from, to) => `${h(from)} <span class="direction-arrow">→</span> ${h(to)}`;
export const field = (name, label, value = '', type = 'text', attrs = '') =>
  `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${h(value)}" ${attrs}></label>`;

let supportPhone = '9717732597';
let isDriver = false;
let onLanguage = () => {};
let installPrompt;
let toastTimer;
let installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function setupShell({driver = false, render = () => {}} = {}) {
  isDriver = driver;
  onLanguage = render;
  renderShell();
  navigator.serviceWorker?.register('/rides/sw.js').catch(() => {});
}

export function setSupport(number) { if (phoneNumber(number)) supportPhone = number; renderShell(); }

function renderShell() {
  document.documentElement.lang = language;
  document.documentElement.dataset.theme = theme;
  $('meta[name="theme-color"]').content = {blue: '#204ff5', orange: '#ba4820', storepro: '#166b50'}[theme];
  $('#header').innerHTML = `<div class="wrap nav">
    <a class="brand" href="${location.port === '5500' && ['localhost', '127.0.0.1'].includes(location.hostname) ? '/storepro/dist/index.html' : '/'}" aria-label="StorePro home"><img src="/assets/brand/storepro-public-mark.svg" alt="" width="34" height="34"><span>StorePro</span></a><a class="ride-brand" href="/rides/">BookMax <span>${T('Rides', 'राइड')}</span></a>
    <div class="nav-actions">
      ${btn('appearance', document.documentElement.dataset.appearance === 'dark' ? T('Light theme', 'लाइट थीम') : T('Dark theme', 'डार्क थीम'), '', 'quiet appearance')}
      ${btn('language', T('हिंदी', 'English'), '', 'quiet language', `title="${T('हिंदी में देखें', 'Switch to English')}"`)}
      ${installed ? '' : btn('install', T('Install app', 'ऐप जोड़ें'), 'download', 'soft install')}
      ${isDriver ? `<a class="btn quiet nav-driver" href="/rides/" aria-label="${T('Find rides', 'राइड खोजें')}">${icon('arrow', 17)}<span>${T('Find rides', 'राइड खोजें')}</span></a>` :
        `<a class="btn quiet nav-driver" href="/rides/driver/" aria-label="${T('Driver sign-in', 'चालक लॉगिन')}">${icon('steering', 18)}<span>${T('Driver sign-in', 'चालक लॉगिन')}</span></a>`}
    </div></div>`;
  $('#footer').innerHTML = `<div><strong>BookMax · StorePro</strong><p>${T('A nonprofit project connecting passengers and independent drivers.', 'यात्रियों और स्वतंत्र चालकों को जोड़ने वाली गैर-लाभकारी पहल।')}</p></div>
    <div class="footer-links">${btn('terms', T('Terms', 'शर्तें'), '', 'quiet')}${btn('privacy', T('Privacy', 'गोपनीयता'), '', 'quiet')}
      ${btn('theme', T('Theme', 'थीम'), '', 'quiet')}<a class="btn quiet" href="${tel(supportPhone)}">${icon('phone', 15)}+91 ${h(supportPhone)}</a>
      ${isDriver ? '' : `<a class="btn quiet footer-driver" href="/rides/driver/">${T('Driver sign-in', 'चालक लॉगिन')}</a>`}
    </div>`;
}

export function dialog(title, content, extraClass = '') {
  const element = $('#dialog');
  element.className = extraClass;
  element.innerHTML = `<div class="dialog-header"><h2 id="dialog-title">${title}</h2>
    ${btn('close-dialog', `<span class="sr-only">${T('Close', 'बंद करें')}</span>`, 'close', 'quiet icon-button')}</div>
    <div class="dialog-body">${content}</div>`;
  element.scrollTop = 0;
  if (!element.open) element.showModal();
  return element;
}

export function closeDialog() { const element = $('#dialog'); if (element.open) element.close(); }

export function flash(message) {
  const element = $('#toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 4000);
}

export function alertError(message, container = $('#dialog')) {
  const area = $('[data-error]', container);
  if (!area) { flash(message); return; }
  area.hidden = false;
  area.textContent = message;
  area.focus({preventScroll: false});
}

// Live Server is static; its local API runs on port 4173 on the same host.
export {rideApiUrl};

export async function api(path, {method = 'GET', body, signal} = {}) {
  const headers = {};
  let content;
  if (body instanceof Blob) { headers['Content-Type'] = body.type; content = body; }
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; content = JSON.stringify(body); }
  const response = await fetch(rideApiUrl(path), {method, headers, body: content, credentials: 'include', cache: 'no-store', signal});
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'service_unavailable');
    error.status = response.status;
    throw error;
  }
  return result;
}

export function errorText(error) {
  return {
    invalid_login: T('Check the mobile number and private key, then try again.', 'मोबाइल नंबर और निजी कुंजी जाँचें, फिर कोशिश करें।'),
    login_limited: T('Too many attempts. Try again in 10 minutes.', 'बहुत अधिक प्रयास। 10 मिनट में दोबारा कोशिश करें।'),
    sign_in: T('Your session ended. Sign in again.', 'सत्र समाप्त हो गया। फिर से लॉगिन करें।'),
    invalid_phone: T('Enter a valid 10-digit Indian mobile number.', 'सही 10 अंकों का भारतीय मोबाइल नंबर डालें।'),
    invalid_input: T('Check the values and try again. Advance cannot exceed the lowest row fare.', 'मान जाँचें। अग्रिम राशि सबसे कम पंक्ति के किराए से अधिक नहीं हो सकती।'),
    invalid_vehicle: T('Enter a valid vehicle and registration number.', 'सही गाड़ी और पंजीकरण नंबर डालें।'),
    invalid_route: T('Choose different starting and destination towns.', 'प्रस्थान और गंतव्य के शहर अलग रखें।'),
    invalid_stops: T('Enter up to six different route stops, with up to 60 characters each. Leave out the start and destination.', 'अधिकतम छह अलग-अलग ठहराव लिखें। हर नाम अधिकतम 60 अक्षरों का हो और उसमें शुरुआत या गंतव्य शामिल न हो।'),
    invalid_date: T('Choose today or a date within the next 180 days.', 'आज या अगले 180 दिनों के भीतर की तारीख चुनें।'),
    plate_in_use: T('A vehicle with that registration already exists.', 'इस पंजीकरण की गाड़ी पहले से मौजूद है।'),
    phone_in_use: T('A driver with that mobile number already exists.', 'इस नंबर का चालक पहले से मौजूद है।'),
    contact_consent: T('Get consent to publish the driver’s contact before adding them.', 'चालक को जोड़ने से पहले उनका संपर्क प्रकाशित करने की सहमति लें।'),
    policy_required: T('Enter the booking token refund terms.', 'बुकिंग टोकन वापसी की शर्तें दर्ज करें।'),
    active_ride: T('This vehicle has an active ride. Complete or cancel it before replacing its registration or posting another ride that day.', 'इस गाड़ी की सक्रिय यात्रा है। पंजीकरण बदलने या उसी दिन नई यात्रा जोड़ने से पहले उसे पूरा या रद्द करें।'),
    booking_protects_trip: T('A confirmed booking uses these journey details. Contact the passengers and cancel the ride before changing its route, pickup, date or boarding time.', 'पक्की बुकिंग में यह यात्रा विवरण है। रूट, पिकअप, तारीख या बोर्डिंग का समय बदलने से पहले यात्रियों को बताकर यात्रा रद्द करें।'),
    ride_changed: T('Ride details changed. Refresh the ride and review the latest values.', 'यात्रा का विवरण बदला है। रिफ्रेश करके नए मान जाँचें।'),
    seat_unavailable: T('One or more seats changed. Refresh and select available seats again.', 'एक या अधिक सीटों की स्थिति बदली है। रिफ्रेश कर खाली सीटें चुनें।'),
    verify_advance: T('Verify receipt of the booking token before confirming the seats.', 'सीट पक्की करने से पहले बुकिंग टोकन मिलना जाँचें।'),
    cannot_depart: T('A ride can depart today after boarding opens and all seats are filled.', 'बोर्डिंग खुलने और आज सभी सीटें भरने के बाद यात्रा शुरू करें।'),
    receipt_missing: T('This booking link is invalid or no longer available. Ask your driver for the link again.', 'यह बुकिंग लिंक गलत है या अब उपलब्ध नहीं है। चालक से लिंक दोबारा लें।'),
    invalid_file: T('Select a supported JPG, PNG or PDF file.', 'सही JPG, PNG या PDF फ़ाइल चुनें।'),
    file_too_big: T('The file is too large. Choose a smaller file.', 'फ़ाइल बहुत बड़ी है। छोटी फ़ाइल चुनें।'),
  }[error.message] || T('BookMax could not complete that request. Check your internet connection and try again.', 'BookMax अनुरोध पूरा नहीं कर सका। इंटरनेट जाँचें और फिर कोशिश करें।');
}

export const today = indiaDate;

async function install() {
  if (installed) return;
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    try { await prompt.prompt(); return; } catch { /* Show browser steps if prompting is unavailable. */ }
  }
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  dialog(T('Add BookMax to your home screen', 'BookMax होम स्क्रीन पर जोड़ें'), `<ol class="install-steps">
    <li>${apple ? T('Open this page in Safari.', 'यह पेज Safari में खोलें।') : T('Open BookMax in Chrome on Android or Chrome/Edge on desktop.', 'BookMax को Android पर Chrome या कंप्यूटर में Chrome/Edge में खोलें।')}</li>
    <li>${apple ? T('Tap Share, then Add to Home Screen.', 'Share दबाएँ, फिर Add to Home Screen चुनें।') : T('Open the browser menu and choose Install app or Add to Home screen.', 'ब्राउज़र मेनू में Install app या Add to Home screen चुनें।')}</li>
    <li>${T('Confirm to open BookMax directly from its icon.', 'पुष्टि करें, फिर आइकन से सीधे BookMax खोलें।')}</li></ol>`);
}

window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; });
window.addEventListener('appinstalled', () => { installed = true; installPrompt = null; renderShell(); });
document.addEventListener('click', event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'appearance') {
    const value = document.documentElement.dataset.appearance === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.appearance = value;
    remember('storepro_public_theme', value);
    renderShell();
  } else if (action === 'language') {
    language = T('hi', 'en');
    remember('bookmax-language', language);
    closeDialog();
    renderShell();
    onLanguage();
  } else if (action === 'theme') {
    dialog(T('Choose a theme', 'थीम चुनें'), `<div class="theme-options">${themes.map((value, i) =>
      btn('apply-theme', [T('Blue', 'नीला'), T('Orange', 'नारंगी'), T('StorePro green', 'StorePro हरा')][i], '', theme === value ? 'primary' : 'secondary', `data-theme-option="${value}"`)).join('')}</div>`);
  } else if (action === 'apply-theme') {
    const value = event.target.closest('[data-theme-option]').dataset.themeOption;
    if (themes.includes(value)) { theme = value; remember('bookmax-theme', value); renderShell(); }
    closeDialog();
  } else if (action === 'install') install();
  else if (action === 'terms' || action === 'privacy') {
    const contents = policyContents(action, language, supportPhone);
    dialog(contents.title, contents.body);
  } else if (action === 'close-dialog') closeDialog();
});
