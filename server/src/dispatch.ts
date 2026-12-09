import type { Order } from '../../src/types/index.ts';
import { DISPATCH, offerStage } from '../../src/utils/dispatch.ts';
import { pool } from './db.ts';
import type { LiveDrivers } from './drivers.ts';
import { rowToOrder } from './orders.ts';

function distanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/**
 * Pedidos "a la deriva": sin repartidor, esperando que alguien los tome.
 * Cada segundo se ofrecen a los repartidores libres del grupo: primero a los
 * que están cerca del punto de recoger, y pasado un rato a todos.
 */
export class Dispatcher {
  private open = new Map<string, Order>();
  /** pedido -> repartidores a los que ya se les mostró */
  private offered = new Map<string, Set<string>>();

  async load() {
    const { rows } = await pool.query(
      `select * from orders
       where status = 'pending' and driver_id is null and admin_id is not null`
    );
    for (const r of rows) {
      this.open.set(r.id, rowToOrder(r));
    }
  }

  /** Mantener la lista al día con cada cambio de un pedido */
  sync(order: Order) {
    if (order.status === 'pending' && !order.driverId && order.adminId) {
      this.open.set(order.id, order);
    } else {
      this.open.delete(order.id);
    }
  }

  /** A quién se le había mostrado (para avisarles que ya no está) */
  offeredTo(orderId: string): string[] {
    return [...(this.offered.get(orderId) ?? [])];
  }

  /** ¿Este repartidor puede tomarlo? (se le ofreció o ya está abierto a todos) */
  canClaim(orderId: string, driverId: string) {
    const o = this.open.get(orderId);
    return (
      !!o &&
      (this.offered.get(orderId)?.has(driverId) ||
        offerStage(o.createdAt) === 'all')
    );
  }

  /** Al reconectarse, un repartidor vuelve a recibir lo que sigue abierto */
  forgetDriver(driverId: string) {
    for (const set of this.offered.values()) {
      set.delete(driverId);
    }
  }

  /** Llamar cada segundo: manda cada pedido abierto a los nuevos repartidores que califican */
  tick(live: LiveDrivers, send: (driverId: string, order: Order) => void) {
    for (const id of this.offered.keys()) {
      if (!this.open.has(id)) {
        this.offered.delete(id);
      }
    }
    for (const order of this.open.values()) {
      if (!order.adminId) {
        continue;
      }
      const stage = offerStage(order.createdAt);
      const pickup = order.pickup ?? order.dropoff;
      let set = this.offered.get(order.id);
      if (!set) {
        set = new Set();
        this.offered.set(order.id, set);
      }
      for (const d of live.availableInGroup(order.adminId)) {
        if (set.has(d.id)) {
          continue;
        }
        if (stage === 'all' || distanceM(d, pickup) <= DISPATCH.nearM) {
          set.add(d.id);
          send(d.id, order);
        }
      }
    }
  }
}
