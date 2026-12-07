const MASTER_SETTINGS = 'https://docs.google.com/spreadsheets/d/1U1T-OS6xx3xRRn2O7KoTw8NE6C-IwrQs6r88sACpejo/gviz/tq?tqx=out:json&sheet=Settings&headers=1';
const FEED_PATTERN = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

export async function resolveSheetFeed({request = fetch, override = ''} = {}) {
  let url = override;
  if (!url) {
    const registry = await request(MASTER_SETTINGS, {signal: AbortSignal.timeout(12000)});
    if (!registry.ok) throw new Error('master_settings_unavailable');
    const body = await registry.text();
    const match = /^\/\*O_o\*\/\s*google\.visualization\.Query\.setResponse\((\{[\s\S]*\})\);?\s*$/.exec(body);
    if (!match) throw new Error('master_settings_invalid');
    const payload = JSON.parse(match[1]);
    if (payload.status !== 'ok' || !Array.isArray(payload.table?.rows)) throw new Error('master_settings_invalid');
    const matches = payload.table.rows.filter(row => row.c?.[0]?.v === 'RideListingsScriptURL');
    if (matches.length !== 1) throw new Error('ride_feed_not_configured');
    url = String(matches[0].c?.[1]?.v || '').trim();
  }
  if (!FEED_PATTERN.test(url)) throw new Error('ride_feed_invalid');
  return url;
}

export async function loadSheetListings({request = fetch, override = ''} = {}) {
  const url = await resolveSheetFeed({request, override});
  const upstream = await request(url, {signal: AbortSignal.timeout(12000)});
  if (!upstream.ok || !(upstream.headers.get('content-type') || '').includes('application/json')) throw new Error('ride_feed_unavailable');
  const payload = await upstream.json();
  if (!Array.isArray(payload.rides) || payload.rides.length > 100) throw new Error('ride_feed_invalid');
  return {rides: payload.rides, examples: false, support: '9717732597'};
}
