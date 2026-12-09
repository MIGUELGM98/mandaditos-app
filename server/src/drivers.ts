import type { Driver, UserSession } from '../../src/types/index.ts';
import { pool } from './db.ts';
import { driverStats } from './orders.ts';

const STALE_MS = 15_000;
const PERSIST_EVERY_MS = 10_000;
const COLORS = [
  '#F97316',
  '#10B981',
  '#3B82F6',
  '#A855F7',
  '#EF4444',
  '#14B8A6',
  '#EAB308',
  '#EC4899',
];

const colorFor = (id: string) => {
  let h = 0;
  for (const c of id) {
    h = (h * 31 + c.charCodeAt(0)) >>> 0;
  }
  return COLORS[h % COLORS.length];
};

/** Repartidores conectados ahora mismo (en memoria; la última posición también se guarda en la base) */
export class LiveDrivers {
  private drivers = new Map<string, Driver>();
  private persistedAt = new Map<string, number>();
  /** driverId -> id del pedido activo */
  readonly activeOrder = new Map<string, string>();
  /** driverId -> jefe de grupo al que pertenece */
  private groups = new Map<string, string | null>();
  dirty = true;

  async update(user: UserSession, lat: number, lng: number, online: boolean) {
    const now = Date.now();
    this.groups.set(user.id, user.adminId ?? null);
    let d = this.drivers.get(user.id);
    if (!d) {
      const stats = await driverStats(user.id);
      d = {
        id: user.id,
        name: user.name,
        vehicle: user.vehicle ?? 'Moto',
        rating: stats.rating,
        trips: stats.trips,
        online,
        busy: false,
        lastSeen: now,
        isBot: false,
        avatarColor: colorFor(user.id),
        lat,
        lng,
      };
      this.drivers.set(user.id, d);
    }
    Object.assign(d, {
      lat,
      lng,
      online,
      lastSeen: now,
      busy: this.activeOrder.has(user.id),
    });
    this.dirty = true;

    if (now - (this.persistedAt.get(user.id) ?? 0) > PERSIST_EVERY_MS) {
      this.persistedAt.set(user.id, now);
      pool
        .query(
          `insert into driver_positions (driver_id, lat, lng, updated_at) values ($1, $2, $3, $4)
           on conflict (driver_id) do update set lat = $2, lng = $3, updated_at = $4`,
          [user.id, lat, lng, now]
        )
        .catch(() => undefined);
    }
  }

  remove(id: string) {
    if (this.drivers.delete(id)) {
      this.dirty = true;
    }
  }

  async refreshStats(id: string) {
    const d = this.drivers.get(id);
    if (d) {
      Object.assign(d, await driverStats(id));
      this.dirty = true;
    }
  }

  setActive(driverId: string, orderId: string | null) {
    if (orderId) {
      this.activeOrder.set(driverId, orderId);
    } else {
      this.activeOrder.delete(driverId);
    }
    const d = this.drivers.get(driverId);
    if (d) {
      d.busy = !!orderId;
      this.dirty = true;
    }
  }

  isAvailable(id: string) {
    const d = this.drivers.get(id);
    return !!d && d.online && !this.activeOrder.has(id);
  }

  pruneStale() {
    const now = Date.now();
    for (const [id, d] of this.drivers) {
      if (now - d.lastSeen > STALE_MS) {
        this.remove(id);
      }
    }
  }

  /** Última posición conocida (aunque se haya puesto "desconectado") */
  position(id: string) {
    const d = this.drivers.get(id);
    return d ? { lat: d.lat, lng: d.lng } : null;
  }

  /** Repartidores de un grupo que pueden tomar un pedido ahora (conectados y libres) */
  availableInGroup(adminId: string): Driver[] {
    return [...this.drivers.values()].filter(
      (d) => this.groups.get(d.id) === adminId && this.isAvailable(d.id)
    );
  }

  list(): Driver[] {
    return [...this.drivers.values()].filter((d) => d.online);
  }
}
