import type { LatLng } from '@/types';

const cache = new Map<string, string>();

export const coordsLabel = (p: LatLng) =>
  `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;

/** Nombre de la calle a partir de coordenadas (Nominatim / OpenStreetMap) */
export async function reverseGeocode(p: LatLng): Promise<string> {
  const key = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  try {
    const url =
      'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=es' +
      `&lat=${p.lat}&lon=${p.lng}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(String(res.status));
    }
    const data = await res.json();
    const a = data?.address ?? {};
    const street = [a.road, a.house_number].filter(Boolean).join(' ');
    const area =
      a.neighbourhood || a.suburb || a.quarter || a.city_district || '';
    const label =
      [street, area].filter(Boolean).join(', ') ||
      data?.display_name ||
      coordsLabel(p);
    cache.set(key, label);
    return label;
  } catch {
    return coordsLabel(p);
  }
}
