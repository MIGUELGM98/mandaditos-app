const env = import.meta.env;

const num = (value: string | undefined, fallback: number): number => {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export const appConfig = {
  appName: 'Mandaditos',
  city: {
    name: env.VITE_CITY_NAME || 'Ciudad de México',
    center: {
      lat: num(env.VITE_CITY_LAT, 19.4326),
      lng: num(env.VITE_CITY_LNG, -99.1332),
    },
  },
  currency: 'MXN',
  search: {
    /** Radio en metros para mostrar repartidores cercanos */
    radiusM: 5000,
  },
  pricing: {
    baseFee: 25,
    perKm: 8,
    minFee: 30,
  },
  bots: {
    count: num(env.VITE_BOT_COUNT, 6),
    spawnRadiusM: 2500,
    wanderRadiusM: 3000,
    acceptRate: 0.9,
  },
  sim: {
    tickMs: 1000,
    wanderSpeedKmh: 22,
    /** Velocidad "real" usada para calcular tiempos estimados */
    jobSpeedKmh: 30,
    /** Multiplicador para que la demo no tarde lo mismo que un viaje real */
    timeScale: num(env.VITE_SIM_TIME_SCALE, 5),
    /** Factor para estimar distancia por calle a partir de línea recta */
    roadFactor: 1.3,
  },
  realtime: {
    /** Un repartidor real sin señal por este tiempo se oculta */
    staleAfterMs: 15000,
  },
  routing: {
    useOsrm: env.VITE_USE_OSRM !== 'false',
    osrmUrl: env.VITE_OSRM_URL || 'https://router.project-osrm.org',
  },
  map: {
    /** Mapas de OpenStreetMap (no requieren llave; para producción usa un proveedor con plan propio) */
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    defaultZoom: 15,
  },
} as const;
