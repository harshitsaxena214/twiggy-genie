export interface Point {
  lat: number;
  lng: number;
}

export const TRAVEL_KMH = 25;
const EARTH_DIAMETER_KM = 12742;

export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return EARTH_DIAMETER_KM * Math.asin(Math.sqrt(h));
}

/** Delivery ETA in whole minutes, rounded up so we never promise too early. */
export function etaMinutes(prepMinutes: number, from: Point, to: Point): number {
  return Math.ceil(prepMinutes + (distanceKm(from, to) / TRAVEL_KMH) * 60);
}
