import {rideApiUrl, startingFare} from './domain.js';

const cards = document.querySelector('[data-home-rides]');
const status = document.querySelector('[data-rides-status]');
const dayLabel = new Intl.DateTimeFormat('en-IN', {weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata'});

function renderRide(ride) {
  const card = document.querySelector('#homeRideCard').content.cloneNode(true);
  const hasBooked = Number.isInteger(ride.booked);
  const capacity = ride.layout.reduce((sum, count) => sum + count, 0);
  const taken = hasBooked ? ride.booked : ride.occupied.length;
  const countLabel = hasBooked ? 'booked' : 'occupied';
  card.querySelector('.home-ride-count').textContent = `${taken} of ${capacity} seats ${countLabel} · ${ride.free} open`;
  card.querySelector('h3').textContent = `${ride.from} → ${ride.to}`;
  const example = ride.example || /^sample-/i.test(ride.id);
  card.querySelector('.home-ride-when').textContent = [example ? 'Sample' : '', ride.name, dayLabel.format(new Date(ride.day + 'T12:00:00+05:30'))].filter(Boolean).join(' · ');
  card.querySelector('.home-ride-fare').textContent = `From ₹${startingFare(ride).toLocaleString('en-IN')} per seat`;
  if (ride.advance > 0) card.querySelector('.home-ride-fare').append(` · ₹${ride.advance.toLocaleString('en-IN')} token per seat`);
  const link = '/rides/?ride=' + encodeURIComponent(ride.id);
  card.querySelector('[data-review]').href = link + '&view=review';
  const book = card.querySelector('[data-book]');
  if (ride.free > 0 && (example || ride.driver.phone)) book.href = link + '&view=book';
  else book.remove();
  return card;
}

async function loadHomeRides() {
  try {
    const response = await fetch(rideApiUrl('listings'), {cache: 'no-store', credentials: 'omit'});
    if (!response.ok) throw new Error('listings_unavailable');
    const {rides, sheetUnavailable} = await response.json();
    cards.replaceChildren(...rides.slice(0, 2).map(renderRide));
    status.textContent = sheetUnavailable ? 'Some sheet listings are temporarily unavailable.' : rides.length ? '' : 'No upcoming rides are listed.';
  } catch {
    cards.replaceChildren();
    status.textContent = 'Upcoming rides are temporarily unavailable.';
  }
}
loadHomeRides();
window.addEventListener('pageshow', event => { if (event.persisted) loadHomeRides(); });
