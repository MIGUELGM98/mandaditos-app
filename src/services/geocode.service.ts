import { appConfig } from '@/config/app.config';
import type { LatLng, Place } from '@/types';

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

/**
 * Buscar una dirección o lugar dentro de la ciudad (Nominatim / OpenStreetMap).
 * Se llama al tocar "Buscar", no en cada tecla (lo pide su política de uso).
 */
export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 3) {
    return [];
  }
  const { lat, lng } = appConfig.city.center;
  const d = 0.12; // ~13 km alrededor del centro
  try {
    const url =
      'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6' +
      `&accept-language=es&countrycodes=mx&bounded=1` +
      `&viewbox=${lng - d},${lat + d},${lng + d},${lat - d}` +
      `&q=${encodeURIComponent(q)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(String(res.status));
    }
    const data: any[] = await res.json();
    return data.map((r) => {
      const a = r.address ?? {};
      const street = [a.road, a.house_number].filter(Boolean).join(' ');
      const area = a.neighbourhood || a.suburb || a.quarter || '';
      const name = r.name && r.name !== a.road ? r.name : '';
      const label =
        [name, street, area].filter(Boolean).join(', ') ||
        String(r.display_name).split(',').slice(0, 3).join(',');
      return { lat: Number(r.lat), lng: Number(r.lon), label };
    });
  } catch {
    return [];
  }
}
