import { appConfig } from '@/config/app.config';
import type { LatLng } from '@/types';
import { distanceM } from '@/utils/geo';

const cache = new Map<string, LatLng[]>();
const keyOf = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;

/**
 * Ruta por calles reales usando OSRM. Si falla (sin internet, límite del
 * servidor demo, etc.) regresa una línea recta para que la app siga funcionando.
 */
export async function getRoute(from: LatLng, to: LatLng): Promise<LatLng[]> {
  const straight = [from, to];
  if (!appConfig.routing.useOsrm) {
    return straight;
  }
  const key = `${keyOf(from)}|${keyOf(to)}`;
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);
  try {
    const url =
      `${appConfig.routing.osrmUrl}/route/v1/driving/` +
      `${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`OSRM ${res.status}`);
    }
    const data = await res.json();
    const coords: [number, number][] | undefined =
      data?.routes?.[0]?.geometry?.coordinates;
    if (!coords?.length) {
      throw new Error('OSRM sin ruta');
    }
    const path = [from, ...coords.map(([lng, lat]) => ({ lat, lng })), to];
    cache.set(key, path);
    return path;
  } catch {
    return straight;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function pathLengthM(path: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += distanceM(path[i - 1], path[i]);
  }
  return total;
}
