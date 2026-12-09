/**
 * Tarifa de envío. Lo usan el portal (para mostrar el estimado) y el servidor
 * (que es quien la fija), así que no importa nada de la app.
 */
export const PRICING = {
  baseFee: 25,
  perKm: 8,
  minFee: 30,
  /** Las calles no van en línea recta: factor para estimar la distancia real */
  roadFactor: 1.3,
} as const;

type Point = { lat: number; lng: number };

function straightM(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** Distancia estimada por calle entre recoger y entregar */
export const tripMeters = (from: Point, to: Point) =>
  straightM(from, to) * PRICING.roadFactor;

export function feeFor(meters: number): number {
  const raw = PRICING.baseFee + (meters / 1000) * PRICING.perKm;
  return Math.max(PRICING.minFee, Math.round(raw / 5) * 5);
}
