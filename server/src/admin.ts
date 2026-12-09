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

/** Zona horaria de los días en las estadísticas (Ciudad Mante = hora del centro) */
const TZ = process.env.STATS_TZ || 'America/Monterrey';

/** Estadísticas del grupo en los últimos `days` días (contando hoy) */
export async function groupStats(adminId: string, days: number) {
  const { rows: byDay } = await pool.query(
    `with o as (
       select *, to_char(to_timestamp(created_at / 1000.0) at time zone $3, 'YYYY-MM-DD') as day
       from orders
       where admin_id = $1
         and created_at >= extract(epoch from ((date_trunc('day', now() at time zone $3)
               - make_interval(days => $2 - 1)) at time zone $3)) * 1000
     )
     select day,
       count(*)::int as total,
       count(*) filter (where status = 'delivered')::int as delivered,
       count(*) filter (where status = 'cancelled')::int as cancelled,
       coalesce(sum(fee) filter (where status = 'delivered'), 0) as earnings
     from o group by day order by day`,
    [adminId, days, TZ]
  );
  const { rows: byDriver } = await pool.query(
    `with o as (
       select *,
         (select min((h->>'at')::bigint) from jsonb_array_elements(history) h
           where h->>'status' = 'accepted') as accepted_at
       from orders
       where admin_id = $1 and driver_id is not null
         and created_at >= extract(epoch from ((date_trunc('day', now() at time zone $3)
               - make_interval(days => $2 - 1)) at time zone $3)) * 1000
     )
     select driver_id as id, max(driver_name) as name,
       count(*) filter (where status = 'delivered')::int as delivered,
       coalesce(sum(fee) filter (where status = 'delivered'), 0) as earnings,
       round(avg((updated_at - created_at) / 60000.0) filter (where status = 'delivered'))::int as "avgDeliveryMin",
       round(avg((accepted_at - created_at) / 1000.0))::int as "avgTakeSec"
     from o group by driver_id order by delivered desc, name`,
    [adminId, days, TZ]
  );
  return {
    days: byDay.map((r) => ({
      day: r.day as string,
      total: r.total as number,
      delivered: r.delivered as number,
      cancelled: r.cancelled as number,
      earnings: Number(r.earnings),
    })),
    drivers: byDriver.map((r) => ({
      id: r.id as string,
      name: r.name as string,
      delivered: r.delivered as number,
      earnings: Number(r.earnings),
      avgDeliveryMin: r.avgDeliveryMin as number | null,
      avgTakeSec: r.avgTakeSec as number | null,
    })),
  };
}
