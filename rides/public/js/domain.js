const indiaOffset = 5.5 * 60 * 60 * 1000;

export function indiaDate(time = Date.now()) {
  return new Date(time + indiaOffset).toISOString().slice(0, 10);
}

export function nextDate(days = 1) {
  return indiaDate(Date.now() + days * 86400000);
}

export function indiaTime(time = Date.now()) {
  return new Date(time + indiaOffset).toISOString().slice(11, 16);
}

export function seatsFor(layout) {
  return layout.flatMap((count, row) => Array.from({length: count}, (_, i) => ({
    id: `${['F', 'M', 'R'][row]}${i + 1}`,
    row,
  })));
}

export const MAX_ROUTE_STOPS = 6;

export function startingFare(ride) {
  const available = seatsFor(ride.layout).filter(seat => !ride.occupied.includes(seat.id));
  return Math.min(...(available.length ? available.map(seat => ride.fares[seat.row]) : ride.fares.filter(Boolean)));
}

export function rideApiUrl(path) {
  const live = location.port === '5500' && ['localhost', '127.0.0.1'].includes(location.hostname);
  return live ? `${location.protocol}//${location.hostname}:4173/rides/api/${path}` : `/rides/api/${path}`;
}

export function routeStops(value, from, to) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_ROUTE_STOPS) return null;
  const seen = new Set([from.trim().toLowerCase(), to.trim().toLowerCase()]);
  const stops = [];
  for (const entry of value) {
    if (typeof entry !== 'string') return null;
    const stop = entry.trim();
    const key = stop.toLowerCase();
    if (!stop || stop.length > 60 || /[\r\n]/.test(stop) || seen.has(key)) return null;
    seen.add(key);
    stops.push(stop);
  }
  return stops;
}

export function phoneNumber(value) {
  const input = String(value ?? '').trim();
  return /^(?:\+91[ -]?)?[6-9]\d{9}$/.test(input) ? input.slice(-10) : null;
}

export function departureEstimate(remaining, rate) {
  if (!rate || remaining <= 0) return null;
  function probability(minutes) {
    const mean = (rate * minutes) / 60;
    let term = Math.exp(-mean);
    let sum = term;
    for (let i = 1; i < remaining; i++) {
      term *= mean / i;
      sum += term;
    }
    return Math.max(0, Math.min(1, 1 - sum));
  }
  function quantile(target) {
    let low = 0;
    let high = Math.max(60, (remaining / rate) * 180);
    while (probability(high) < target) high *= 2;
    for (let i = 0; i < 30; i++) {
      const midpoint = (low + high) / 2;
      if (probability(midpoint) < target) low = midpoint;
      else high = midpoint;
    }
    return Math.ceil(high / 5) * 5;
  }
  return {low: quantile(0.25), high: quantile(0.8), chance: Math.round(probability(60) * 100)};
}
