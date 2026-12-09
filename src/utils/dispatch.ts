/**
 * Reparto automático: un pedido nuevo se ofrece primero a los repartidores
 * del grupo que están cerca de donde hay que recoger, y si nadie lo toma,
 * a todo el grupo. El primero que lo acepta se lo queda.
 * Lo usan el servidor (que decide a quién se le muestra) y la app (textos).
 */
export const DISPATCH = {
  /** Radio de "cerca" alrededor del punto de recoger */
  nearM: 3000,
  /** Cuánto tiempo solo lo ven los cercanos antes de abrirlo a todos */
  nearOnlyMs: 45_000,
} as const;

/** Etapa del reparto de un pedido sin repartidor */
export const offerStage = (createdAt: number, now = Date.now()) =>
  now - createdAt < DISPATCH.nearOnlyMs ? 'near' : 'all';

/** Segundos que faltan para que se abra a todo el grupo */
export const secondsToAll = (createdAt: number, now = Date.now()) =>
  Math.max(0, Math.ceil((createdAt + DISPATCH.nearOnlyMs - now) / 1000));
