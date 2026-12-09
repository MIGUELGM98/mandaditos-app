import { appConfig } from '@/config/app.config';
import type { LatLng } from '@/types';

const EARTH_RADIUS_M = 6371000;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Distancia en línea recta (haversine) en metros */
export function distanceM(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Distancia estimada por calle */
export function roadDistanceM(a: LatLng, b: LatLng): number {
  return distanceM(a, b) * appConfig.sim.roadFactor;
}

export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) *
      Math.cos(toRad(b.lat)) *
      Math.cos(toRad(b.lng - a.lng));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function interpolate(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

export function randomPointAround(
  center: LatLng,
  minM: number,
  maxM: number
): LatLng {
  const d = minM + Math.random() * (maxM - minM);
  const angle = Math.random() * 2 * Math.PI;
  const dLat = (d * Math.cos(angle)) / 111320;
  const dLng = (d * Math.sin(angle)) / (111320 * Math.cos(toRad(center.lat)));
  return { lat: center.lat + dLat, lng: center.lng + dLng };
}

export const kmhToMps = (kmh: number) => kmh / 3.6;

export function formatDistance(m: number): string {
  if (m < 1000) {
    return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  }
  return `${(m / 1000).toFixed(1)} km`;
}

/** Minutos estimados a velocidad real de moto */
export function etaMinutes(m: number): number {
  const seconds = m / kmhToMps(appConfig.sim.jobSpeedKmh);
  return Math.max(1, Math.ceil(seconds / 60));
}

export function formatEta(m: number): string {
  if (m < 60) {
    return 'Llegando';
  }
  return `${etaMinutes(m)} min`;
}
