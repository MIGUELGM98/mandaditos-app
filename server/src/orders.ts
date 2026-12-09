import { z } from 'zod';
import type {
  ChatMessage,
  Order,
  OrderStatus,
  UserSession,
} from '../../src/types/index.ts';
import { pool } from './db.ts';

// ---------- Validación de lo que manda el navegador ----------
const id = z.string().regex(/^[a-z0-9-]{6,64}$/i);
const point = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
const place = point.extend({ label: z.string().trim().min(1).max(200) });

export const newOrderSchema = z.object({
  id,
  code: z.string().regex(/^MD-\d{4}$/),
  driverId: z.string().min(1).max(80),
  driverName: z.string().trim().min(1).max(60),
  driverVehicle: z.string().trim().min(1).max(60),
  driverIsBot: z.boolean(),
  category: z.enum(['food', 'pharmacy', 'grocery', 'package', 'other']),
  description: z.string().trim().min(5).max(300),
  pickup: place.nullable(),
  dropoff: place,
  budget: z.number().min(0).max(20000).nullable(),
  fee: z.number().min(0).max(5000),
  payment: z.enum(['cash', 'transfer']),
});

export const orderPatchSchema = z.object({
  id,
  patch: z
    .object({
      status: z
        .enum([
          'pending',
          'accepted',
          'delivering',
          'delivered',
          'rejected',
          'cancelled',
        ])
        .optional(),
      route: z.array(point).max(5000).nullable().optional(),
      rating: z.number().int().min(1).max(5).optional(),
    })
    .strict(),
});

export const messageSchema = z.object({
  id,
  orderId: id,
  senderId: z.string().min(1).max(80),
  text: z.string().trim().min(1).max(500),
});

// ---------- Filas <-> objetos ----------
export function rowToOrder(r: any): Order {
  return {
    id: r.id,
    code: r.code,
    clientId: r.client_id,
    clientName: r.client_name,
    driverId: r.driver_id,
    driverName: r.driver_name,
    driverVehicle: r.driver_vehicle,
    driverIsBot: r.driver_is_bot,
    adminId: r.admin_id ?? null,
    category: r.category,
    description: r.description,
    pickup: r.pickup,
    dropoff: r.dropoff,
    budget: r.budget,
    fee: r.fee,
    payment: r.payment,
    status: r.status,
    history: r.history,
    route: r.route,
    rating: r.rating,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const rowToMessage = (r: any): ChatMessage => ({
  id: r.id,
  orderId: r.order_id,
  senderId: r.sender_id,
  senderName: r.sender_name,
  text: r.text,
  createdAt: r.created_at,
});

export async function getOrder(orderId: string): Promise<Order | null> {
  const { rows } = await pool.query('select * from orders where id = $1', [
    orderId,
  ]);
  return rows[0] ? rowToOrder(rows[0]) : null;
}

/** Pedidos recientes que le tocan al usuario según su rol, y sus mensajes */
export async function loadForUser(user: UserSession) {
  const where =
    user.role === 'admin'
      ? 'admin_id = $1'
      : user.role === 'driver'
        ? 'driver_id = $1'
        : 'client_id = $1';
  const { rows } = await pool.query(
    `select * from orders where ${where} order by created_at desc limit ${user.role === 'admin' ? 300 : 100}`,
    [user.id]
  );
  const orders = rows.map(rowToOrder);
  const ids = orders.map((o) => o.id);
  const msgs = ids.length
    ? await pool.query(
        'select * from messages where order_id = any($1) order by created_at',
        [ids]
      )
    : { rows: [] };
  return { orders, messages: msgs.rows.map(rowToMessage) };
}

export async function activeOrderIdsByDriver(): Promise<Map<string, string>> {
  const { rows } = await pool.query(
    "select id, driver_id from orders where status in ('accepted', 'delivering') and not driver_is_bot"
  );
  return new Map(rows.map((r) => [r.driver_id, r.id]));
}

export async function driverStats(driverId: string) {
  const { rows } = await pool.query(
    `select count(*) filter (where status = 'delivered') as trips, avg(rating) as rating
     from orders where driver_id = $1`,
    [driverId]
  );
  return {
    trips: Number(rows[0]?.trips ?? 0),
    rating: rows[0]?.rating ? Math.round(Number(rows[0].rating) * 10) / 10 : 5,
  };
}

// ---------- Reglas ----------
export class RuleError extends Error {}

/** Qué papel juega el usuario en el pedido. En pedidos a bots, el cliente también mueve al bot. */
function rolesIn(order: Order, user: UserSession) {
  const asClient = order.clientId === user.id;
  const asDriver =
    order.driverId === user.id || (order.driverIsBot && asClient);
  const asAdmin =
    user.role === 'admin' && !!order.adminId && order.adminId === user.id;
  return { asClient, asDriver, asAdmin };
}

const CLIENT_MOVES: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ['cancelled'],
  accepted: ['cancelled'],
};
const DRIVER_MOVES: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ['accepted', 'rejected'],
  accepted: ['delivering'],
  delivering: ['delivered'],
};
/** El jefe de grupo puede cancelar y avanzar entregas, pero aceptar/rechazar es del repartidor */
const ADMIN_MOVES: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ['cancelled'],
  accepted: ['delivering', 'cancelled'],
  delivering: ['delivered', 'cancelled'],
};
const ACTIVE: OrderStatus[] = ['pending', 'accepted', 'delivering'];

export async function insertOrder(
  input: z.infer<typeof newOrderSchema>,
  client: UserSession,
  check: { driverAvailable: (driverId: string) => boolean }
): Promise<Order> {
  if (client.role !== 'client') {
    throw new RuleError('Solo los clientes pueden hacer pedidos');
  }
  let driverName = input.driverName;
  let driverVehicle = input.driverVehicle;
  let adminId: string | null = null;
  if (input.driverIsBot) {
    if (!input.driverId.startsWith(`bot-${client.id}-`)) {
      throw new RuleError('Repartidor simulado inválido');
    }
  } else {
    const { rows: d } = await pool.query(
      "select * from users where id = $1 and role = 'driver' and active",
      [input.driverId]
    );
    if (!d[0] || !check.driverAvailable(input.driverId)) {
      throw new RuleError('Ese repartidor ya no está disponible');
    }
    driverName = d[0].name;
    driverVehicle = d[0].vehicle ?? 'Moto';
    adminId = d[0].admin_id ?? null;
  }
  const { rows: active } = await pool.query(
    "select 1 from orders where client_id = $1 and status in ('pending', 'accepted', 'delivering') limit 1",
    [client.id]
  );
  if (active.length) {
    throw new RuleError('Ya tienes un pedido en curso');
  }
  const now = Date.now();
  const { rows } = await pool.query(
    `insert into orders (id, code, client_id, client_name, driver_id, driver_name, driver_vehicle,
       driver_is_bot, category, description, pickup, dropoff, budget, fee, payment, status, history,
       route, rating, created_at, updated_at, admin_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'pending',$16,null,null,$17,$17,$18)
     returning *`,
    [
      input.id,
      input.code,
      client.id,
      client.name,
      input.driverId,
      driverName,
      driverVehicle,
      input.driverIsBot,
      input.category,
      input.description,
      input.pickup ? JSON.stringify(input.pickup) : null,
      JSON.stringify(input.dropoff),
      input.budget,
      input.fee,
      input.payment,
      JSON.stringify([{ status: 'pending', at: now }]),
      now,
      adminId,
    ]
  );
  return rowToOrder(rows[0]);
}

export async function applyPatch(
  data: z.infer<typeof orderPatchSchema>,
  user: UserSession,
  check: { driverBusyWith: (driverId: string) => string | undefined }
): Promise<Order> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query(
      'select * from orders where id = $1 for update',
      [data.id]
    );
    if (!rows[0]) {
      throw new RuleError('Pedido no encontrado');
    }
    const order = rowToOrder(rows[0]);
    const { asClient, asDriver, asAdmin } = rolesIn(order, user);
    if (!asClient && !asDriver && !asAdmin) {
      throw new RuleError('Este pedido no es tuyo');
    }
    const { status, route, rating } = data.patch;
    const now = Date.now();

    if (status && status !== order.status) {
      const allowed = [
        ...(asClient ? (CLIENT_MOVES[order.status] ?? []) : []),
        ...(asDriver ? (DRIVER_MOVES[order.status] ?? []) : []),
        ...(asAdmin ? (ADMIN_MOVES[order.status] ?? []) : []),
      ];
      if (!allowed.includes(status)) {
        throw new RuleError(
          `No se puede pasar de "${order.status}" a "${status}"`
        );
      }
      if (status === 'accepted' && !order.driverIsBot) {
        const busy = check.driverBusyWith(order.driverId);
        if (busy && busy !== order.id) {
          throw new RuleError('Termina tu pedido actual antes de aceptar otro');
        }
      }
      order.history.push({ status, at: now });
      order.status = status;
    }
    // Trazar la ruta es del repartidor; borrarla (route: null) viene junto con
    // cancelar/entregar y se permite a quien pudo hacer ese cambio de estado
    if (route !== undefined && route !== null) {
      if (!asDriver) {
        throw new RuleError('Solo el repartidor actualiza la ruta');
      }
      order.route = ACTIVE.includes(order.status) ? route : null;
    } else if (route === null && asDriver) {
      order.route = null;
    }
    if (!ACTIVE.includes(order.status)) {
      order.route = null;
    }
    if (rating !== undefined) {
      if (!asClient || order.status !== 'delivered' || order.rating) {
        throw new RuleError(
          'Solo puedes calificar una vez, después de la entrega'
        );
      }
      order.rating = rating;
    }

    const res = await client.query(
      `update orders set status = $2, history = $3, route = $4, rating = $5, updated_at = $6
       where id = $1 returning *`,
      [
        order.id,
        order.status,
        JSON.stringify(order.history),
        order.route ? JSON.stringify(order.route) : null,
        order.rating,
        now,
      ]
    );
    await client.query('commit');
    return rowToOrder(res.rows[0]);
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

export async function insertMessage(
  data: z.infer<typeof messageSchema>,
  user: UserSession
): Promise<{ message: ChatMessage; order: Order }> {
  const order = await getOrder(data.orderId);
  if (!order) {
    throw new RuleError('Pedido no encontrado');
  }
  let senderName: string;
  if (
    data.senderId === user.id &&
    (order.clientId === user.id || order.driverId === user.id)
  ) {
    senderName = user.name;
  } else if (
    order.driverIsBot &&
    order.clientId === user.id &&
    data.senderId === order.driverId
  ) {
    senderName = order.driverName;
  } else {
    throw new RuleError('No puedes escribir en este chat');
  }
  const { rows } = await pool.query(
    `insert into messages (id, order_id, sender_id, sender_name, text, created_at)
     values ($1, $2, $3, $4, $5, $6) returning *`,
    [data.id, order.id, data.senderId, senderName, data.text, Date.now()]
  );
  return { message: rowToMessage(rows[0]), order };
}

export const assignSchema = z.object({
  id,
  driverId: z.string().min(1).max(80),
});

/**
 * El administrador pasa un pedido (pendiente, aceptado o rechazado) a otro repartidor de su grupo.
 * El pedido vuelve a "pendiente" para que el nuevo repartidor lo acepte.
 */
export async function assignOrder(
  data: z.infer<typeof assignSchema>,
  admin: UserSession,
  check: { driverBusyWith: (driverId: string) => string | undefined }
): Promise<{ order: Order; previousDriverId: string }> {
  if (admin.role !== 'admin') {
    throw new RuleError('Solo un administrador puede reasignar pedidos');
  }
  const client = await pool.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query(
      'select * from orders where id = $1 for update',
      [data.id]
    );
    const order = rows[0] ? rowToOrder(rows[0]) : null;
    if (!order || order.adminId !== admin.id) {
      throw new RuleError('Ese pedido no es de tu grupo');
    }
    if (!['pending', 'accepted', 'rejected'].includes(order.status)) {
      throw new RuleError(
        'Solo se reasignan pedidos pendientes, aceptados o rechazados'
      );
    }
    if (order.status === 'rejected') {
      const { rows: other } = await client.query(
        `select 1 from orders where client_id = $1 and id <> $2
           and status in ('pending', 'accepted', 'delivering') limit 1`,
        [order.clientId, order.id]
      );
      if (other.length) {
        throw new RuleError(
          'El cliente ya hizo otro pedido; no se puede reactivar este'
        );
      }
    }
    if (order.driverId === data.driverId) {
      throw new RuleError('El pedido ya es de ese repartidor');
    }
    const { rows: d } = await client.query(
      "select * from users where id = $1 and role = 'driver' and admin_id = $2 and active",
      [data.driverId, admin.id]
    );
    if (!d[0]) {
      throw new RuleError(
        'Ese repartidor no es de tu grupo o está desactivado'
      );
    }
    if (check.driverBusyWith(data.driverId)) {
      throw new RuleError(`${d[0].name} ya tiene un pedido en curso`);
    }
    const now = Date.now();
    order.history.push({ status: 'pending', at: now });
    const res = await client.query(
      `update orders set driver_id = $2, driver_name = $3, driver_vehicle = $4, status = 'pending',
         history = $5, route = null, updated_at = $6
       where id = $1 returning *`,
      [
        order.id,
        d[0].id,
        d[0].name,
        d[0].vehicle ?? 'Moto',
        JSON.stringify(order.history),
        now,
      ]
    );
    await client.query('commit');
    return { order: rowToOrder(res.rows[0]), previousDriverId: order.driverId };
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}
