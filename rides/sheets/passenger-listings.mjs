// Only the driver's public projection belongs here. The workspace also holds private bookings.
export async function passengerListings(readDriverRides, readSheetFeed) {
  const [driverRides, sheetResult] = await Promise.all([
    readDriverRides(),
    readSheetFeed().then(feed => feed, () => null),
  ]);
  if (!sheetResult && !driverRides.length) throw new Error('listing_unavailable');
  const driverIds = new Set(driverRides.map(ride => ride.id));
  const sheetRides = (sheetResult?.rides || []).filter(ride => !driverIds.has(ride.id));
  const rides = [...driverRides, ...sheetRides].sort((a, b) => a.day.localeCompare(b.day));
  return {rides, examples: false, support: sheetResult?.support || '9717732597', sheetUnavailable: !sheetResult};
}
