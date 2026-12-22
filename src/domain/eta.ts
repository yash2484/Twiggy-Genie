export interface Coordinates {
  lat: number;
  lng: number;
}

/** Assumed average rider speed in city traffic. Documented in the README as an assumption. */
export const RIDER_SPEED_KMPH = 25;

const EARTH_RADIUS_KM = 6_371;

export function distanceKm(from: Coordinates, to: Coordinates): number {
  const rad = Math.PI / 180;
  const dLat = (to.lat - from.lat) * rad;
  const dLng = (to.lng - from.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function travelMinutes(from: Coordinates, to: Coordinates): number {
  return Math.ceil((distanceKm(from, to) / RIDER_SPEED_KMPH) * 60);
}

/** A kitchen cooks a cart in parallel, so the slowest dish sets the prep time. */
export function etaMinutes(prepMinutes: readonly number[], travel: number): number {
  return Math.max(0, ...prepMinutes) + travel;
}
