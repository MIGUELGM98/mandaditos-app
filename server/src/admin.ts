import type { GroupDriver } from '../../src/types/index.ts';
import { pool } from './db.ts';

/** Repartidores del grupo de un administrador, con su última ubicación y estadísticas */
export async function groupDrivers(
  adminId: string,
  driverId?: string
): Promise<GroupDriver[]> {
  const { rows } = await pool.query(
    `select u.id, u.name, u.phone, u.vehicle, u.active, u.created_at,
            p.lat, p.lng, p.updated_at as pos_at,
            count(o.*) filter (where o.status = 'delivered') as trips,
            avg(o.rating) as rating,
            coalesce(sum(o.fee) filter (where o.status = 'delivered'), 0) as earnings,
            max(o.id) filter (where o.status in ('accepted', 'delivering')) as active_order_id
     from users u
     left join driver_positions p on p.driver_id = u.id
     left join orders o on o.driver_id = u.id
     where u.role = 'driver' and u.admin_id = $1 ${driverId ? 'and u.id = $2' : ''}
     group by u.id, p.lat, p.lng, p.updated_at
     order by u.active desc, u.name`,
    driverId ? [adminId, driverId] : [adminId]
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    vehicle: r.vehicle ?? 'Moto',
    active: r.active,
    createdAt: r.created_at,
    lastPosition:
      r.lat === null ? null : { lat: r.lat, lng: r.lng, at: r.pos_at },
    trips: Number(r.trips),
    rating: r.rating ? Math.round(Number(r.rating) * 10) / 10 : 5,
    earnings: Number(r.earnings),
    activeOrderId: r.active_order_id ?? null,
  }));
}
