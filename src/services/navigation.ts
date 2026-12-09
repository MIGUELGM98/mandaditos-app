/**
 * Navegación paso a paso para el repartidor (estilo Waze / Google Maps):
 * ruta más corta por calles con OSRM, instrucciones de giro en español,
 * cuánto falta y detección de "te saliste de la ruta".
 */
import { appConfig } from '@/config/app.config';
import type { LatLng } from '@/types';
import { distanceM, kmhToMps } from '@/utils/geo';

export interface NavStep {
  /** "Gira a la derecha en Calle Juárez" */
  text: string;
  icon: string;
  /** Índice del punto de la ruta donde está la maniobra */
  pathIndex: number;
}

export interface NavRoute {
  path: LatLng[];
  /** Distancia acumulada hasta cada punto de la ruta */
  cum: number[];
  distanceM: number;
  durationS: number;
  steps: NavStep[];
  /** true si no hubo servidor de rutas y es línea recta */
  straight: boolean;
}

export interface NavProgress {
  remainingM: number;
  etaS: number;
  /** Qué tan lejos está el repartidor de la línea de la ruta */
  offRouteM: number;
  next: NavStep | null;
  /** Distancia hasta la siguiente maniobra */
  toNextM: number;
  /** Lo que falta por recorrer (para dibujar) */
  remainingPath: LatLng[];
}

// ---------- Instrucciones ----------
const MOD_TEXT: Record<string, string> = {
  right: 'a la derecha',
  'slight right': 'ligeramente a la derecha',
  'sharp right': 'cerrado a la derecha',
  left: 'a la izquierda',
  'slight left': 'ligeramente a la izquierda',
  'sharp left': 'cerrado a la izquierda',
};
const MOD_ICON: Record<string, string> = {
  right: '↱',
  'slight right': '↗',
  'sharp right': '↱',
  left: '↰',
  'slight left': '↖',
  'sharp left': '↰',
  straight: '↑',
  uturn: '↶',
};

interface OsrmStep {
  name?: string;
  maneuver: {
    type: string;
    modifier?: string;
    exit?: number;
    location: [number, number];
  };
}

export function instruction(step: OsrmStep): { text: string; icon: string } {
  const { type, modifier = 'straight', exit } = step.maneuver;
  const street = step.name?.trim();
  const on = street ? ` en ${street}` : '';
  const toward = street ? ` por ${street}` : '';
  if (type === 'arrive') {
    return { text: 'Llegaste a tu destino', icon: '🏁' };
  }
  if (type === 'depart') {
    return { text: `Avanza${toward}`, icon: '↑' };
  }
  if (type === 'roundabout' || type === 'rotary') {
    return {
      text: `En la glorieta toma la ${exit ?? 1}.ª salida${street ? ` hacia ${street}` : ''}`,
      icon: '⟳',
    };
  }
  if (modifier === 'uturn') {
    return { text: `Da vuelta en U${toward}`, icon: '↶' };
  }
  if (modifier === 'straight' || type === 'new name' || type === 'continue') {
    if (modifier in MOD_TEXT && type !== 'new name') {
      return {
        text: `Sigue ${MOD_TEXT[modifier]}${toward}`,
        icon: MOD_ICON[modifier] ?? '↑',
      };
    }
    return { text: `Sigue derecho${toward}`, icon: '↑' };
  }
  const verb =
    type === 'fork'
      ? 'Toma el carril'
      : type === 'merge'
        ? 'Incorpórate'
        : type === 'end of road'
          ? 'Al final de la calle gira'
          : 'Gira';
  return {
    text: `${verb} ${MOD_TEXT[modifier] ?? ''}${on}`.replace(/\s+/g, ' '),
    icon: MOD_ICON[modifier] ?? '↑',
  };
}

// ---------- Geometría ----------
function cumulative(path: LatLng[]): number[] {
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(cum[i - 1] + distanceM(path[i - 1], path[i]));
  }
  return cum;
}

/** Proyecta p sobre la ruta: en qué tramo está, el punto más cercano y a qué distancia */
export function projectOnPath(path: LatLng[], p: LatLng) {
  let best = { index: 0, t: 0, point: path[0], offM: Infinity };
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110540;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const ax = (a.lng - p.lng) * kx;
    const ay = (a.lat - p.lat) * ky;
    const dx = (b.lng - a.lng) * kx;
    const dy = (b.lat - a.lat) * ky;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    if (off < best.offM) {
      best = {
        index: i,
        t,
        offM: off,
        point: {
          lat: a.lat + (b.lat - a.lat) * t,
          lng: a.lng + (b.lng - a.lng) * t,
        },
      };
    }
  }
  if (path.length === 1) {
    best.offM = distanceM(path[0], p);
  }
  return best;
}

/** Lo que falta de una ruta a partir de una posición (para dibujar en el mapa) */
export function remainingPath(path: LatLng[], p: LatLng): LatLng[] {
  if (path.length < 2) {
    return path;
  }
  const { index, point } = projectOnPath(path, p);
  return [point, ...path.slice(index + 1)];
}

function straightRoute(from: LatLng, to: LatLng): NavRoute {
  const path = [from, to];
  const meters = distanceM(from, to) * appConfig.sim.roadFactor;
  return {
    path,
    cum: cumulative(path),
    distanceM: meters,
    durationS: meters / kmhToMps(appConfig.sim.jobSpeedKmh),
    steps: [{ text: 'Dirígete al destino', icon: '↑', pathIndex: 1 }],
    straight: true,
  };
}

/** Ruta más corta por calles (OSRM). Sin servicio, línea recta. */
export async function getNavRoute(from: LatLng, to: LatLng): Promise<NavRoute> {
  if (!appConfig.routing.useOsrm) {
    return straightRoute(from, to);
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const url =
      `${appConfig.routing.osrmUrl}/route/v1/driving/` +
      `${from.lng},${from.lat};${to.lng},${to.lat}` +
      '?overview=full&geometries=geojson&steps=true';
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`OSRM ${res.status}`);
    }
    const data = await res.json();
    const r = data?.routes?.[0];
    const coords: [number, number][] | undefined = r?.geometry?.coordinates;
    if (!coords?.length) {
      throw new Error('OSRM sin ruta');
    }
    const path = [from, ...coords.map(([lng, lat]) => ({ lat, lng })), to];
    const osrmSteps: OsrmStep[] = r.legs?.[0]?.steps ?? [];
    // Ubicar cada maniobra en la ruta (buscando hacia adelante)
    const steps: NavStep[] = [];
    let from_i = 0;
    for (const st of osrmSteps) {
      const [lng, lat] = st.maneuver.location;
      let bestI = from_i;
      let bestD = Infinity;
      for (let i = from_i; i < path.length; i++) {
        const d = distanceM(path[i], { lat, lng });
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
        if (bestD < 2) {
          break;
        }
      }
      from_i = bestI;
      steps.push({ ...instruction(st), pathIndex: bestI });
    }
    return {
      path,
      cum: cumulative(path),
      distanceM: r.distance ?? 0,
      durationS: r.duration ?? 0,
      // El primer paso ("avanza") se salta solo: ya va sobre él
      steps,
      straight: false,
    };
  } catch {
    return straightRoute(from, to);
  } finally {
    window.clearTimeout(timeout);
  }
}

export function navProgress(route: NavRoute, pos: LatLng): NavProgress {
  const { path, cum } = route;
  const total = cum[cum.length - 1] || 1;
  const proj = projectOnPath(path, pos);
  const segLen = (cum[proj.index + 1] ?? cum[proj.index]) - cum[proj.index];
  const along = cum[proj.index] + segLen * proj.t;
  const remainingM = Math.max(0, total - along);
  const next =
    route.steps.find((s) => s.pathIndex > proj.index) ??
    route.steps[route.steps.length - 1] ??
    null;
  const toNextM = next ? Math.max(0, cum[next.pathIndex] - along) : remainingM;
  return {
    remainingM,
    etaS: route.durationS * (remainingM / total),
    offRouteM: proj.offM,
    next,
    toNextM,
    remainingPath: [proj.point, ...path.slice(proj.index + 1)],
  };
}

export function formatEtaSeconds(s: number): string {
  if (s < 60) {
    return 'menos de 1 min';
  }
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** Links para abrir la ruta en las apps de navegación del teléfono */
export const externalNav = (to: LatLng) => ({
  google: `https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}&travelmode=driving`,
  waze: `https://waze.com/ul?ll=${to.lat},${to.lng}&navigate=yes`,
});
