import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import type {
  Order,
  TrackingSnapshot,
  UserSession,
} from '../../src/types/index.ts';
import { groupDrivers, groupStats } from './admin.ts';
import {
  allowAttempt,
  AuthError,
  checkCredentials,
  clearAttempts,
  createSession,
  createUser,
  deleteSession,
  deleteUserSessions,
  hashPassword,
  normalizePhone,
  userByToken,
} from './auth.ts';
import { migrate, pool } from './db.ts';
import { Dispatcher } from './dispatch.ts';
import { LiveDrivers } from './drivers.ts';
import {
  activeOrderIdsByDriver,
  applyPatch,
  assignOrder,
  assignSchema,
  claimOrder,
  claimSchema,
  getOrder,
  guestAction,
  guestOrderSchema,
  insertGuestOrder,
  insertMessage,
  loadForUser,
  messageSchema,
  orderByTracking,
  orderPatchSchema,
  publicOrder,
  RuleError,
} from './orders.ts';
import { ensureAdminSlugs, portalBySlug, portalOfAdmin } from './portal.ts';

const PORT = Number(process.env.PORT ?? 4531);
const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(here, '../../dist');

await migrate();
await ensureAdminSlugs();
const live = new LiveDrivers();
for (const [driverId, orderId] of await activeOrderIdsByDriver()) {
  live.setActive(driverId, orderId);
}
const dispatcher = new Dispatcher();
await dispatcher.load();

// =====================================================================
// HTTP
// =====================================================================
const app = express();
app.set('trust proxy', 1); // Railway pone un proxy delante: para tener la IP real
app.use(express.json({ limit: '100kb' }));

type AuthedRequest = Request & { user: UserSession; token: string };

/** Envuelve handlers async: errores de reglas -> 400, lo demás -> 500 */
const handle =
  (fn: (req: AuthedRequest, res: Response) => Promise<void>) =>
  (req: Request, res: Response) =>
    fn(req as AuthedRequest, res).catch((e) => {
      if (e instanceof AuthError || e instanceof RuleError) {
        res.status(400).json({ error: e.message });
      } else if (e instanceof z.ZodError) {
        res
          .status(400)
          .json({ error: e.issues[0]?.message ?? 'Datos inválidos' });
      } else {
        console.error(e);
        res.status(500).json({ error: 'Error del servidor' });
      }
    });

const requireUser = async (req: Request, res: Response, next: NextFunction) => {
  const token = req.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const user = await userByToken(token).catch(() => null);
  if (!user) {
    res.status(401).json({ error: 'Sesión inválida' });
    return;
  }
  Object.assign(req, { user, token });
  next();
};

const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
  if ((req as AuthedRequest).user.role !== 'admin') {
    res.status(403).json({ error: 'Solo administradores' });
    return;
  }
  next();
};

app.get('/api/health', async (_req, res) => {
  await pool.query('select 1');
  res.json({ ok: true });
});

// ---------- Cuentas ----------
const phoneField = z
  .string()
  .refine((v) => !!normalizePhone(v), 'El teléfono debe tener 10 dígitos');
const passwordField = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .max(72);
const nameField = z.string().trim().min(2, 'Escribe tu nombre').max(40);

app.post(
  '/api/auth/login',
  handle(async (req, res) => {
    const data = z
      .object({ phone: z.string().max(20), password: z.string().max(72) })
      .parse(req.body);
    const key = `login:${req.ip}:${normalizePhone(data.phone) ?? data.phone}`;
    if (!allowAttempt(key, 8, 15 * 60_000)) {
      res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos' });
      return;
    }
    const user = await checkCredentials(data.phone, data.password);
    clearAttempts(key);
    res.json({ user, token: await createSession(user.id) });
  })
);

app.post(
  '/api/auth/logout',
  requireUser,
  handle(async (req, res) => {
    await deleteSession(req.token);
    res.json({ ok: true });
  })
);

app.get(
  '/api/auth/me',
  requireUser,
  handle(async (req, res) => {
    res.json({ user: req.user });
  })
);

// ---------- Administrador: su grupo de repartidores ----------
const admin = express.Router();
admin.use(requireUser, requireAdmin);

admin.get(
  '/drivers',
  handle(async (req, res) => {
    res.json({ drivers: await groupDrivers(req.user.id) });
  })
);

admin.post(
  '/drivers',
  handle(async (req, res) => {
    const data = z
      .object({
        name: nameField,
        phone: phoneField,
        password: passwordField,
        vehicle: z.string().trim().min(2, 'Describe la moto').max(40),
      })
      .parse(req.body);
    const user = await createUser({
      ...data,
      role: 'driver',
      adminId: req.user.id,
    });
    const [driver] = await groupDrivers(req.user.id, user.id);
    res.json({ driver });
  })
);

admin.patch(
  '/drivers/:id',
  handle(async (req, res) => {
    const data = z
      .object({
        name: nameField.optional(),
        vehicle: z.string().trim().min(2).max(40).optional(),
        active: z.boolean().optional(),
        password: passwordField.optional(),
      })
      .strict()
      .parse(req.body);
    const id = String(req.params.id);
    const [current] = await groupDrivers(req.user.id, id);
    if (!current) {
      res.status(404).json({ error: 'Ese repartidor no es de tu grupo' });
      return;
    }
    if (data.active === false && current.activeOrderId) {
      throw new RuleError(
        'Tiene un pedido en curso: reasígnalo o termínalo antes de desactivarlo'
      );
    }
    await pool.query(
      `update users set name = coalesce($2, name), vehicle = coalesce($3, vehicle),
         active = coalesce($4, active), password_hash = coalesce($5, password_hash)
       where id = $1`,
      [
        id,
        data.name ?? null,
        data.vehicle ?? null,
        data.active ?? null,
        data.password ? await hashPassword(data.password) : null,
      ]
    );
    // Desactivar o cambiar contraseña cierra sus sesiones abiertas
    if (data.active === false || data.password) {
      await deleteUserSessions(id);
      io.in(room(id)).disconnectSockets(true);
      live.remove(id);
    }
    const [driver] = await groupDrivers(req.user.id, id);
    res.json({ driver });
  })
);

admin.get(
  '/stats',
  handle(async (req, res) => {
    const days = z.coerce
      .number()
      .int()
      .min(1)
      .max(90)
      .catch(7)
      .parse(req.query.days);
    res.json(await groupStats(req.user.id, days));
  })
);

admin.get(
  '/portal',
  handle(async (req, res) => {
    res.json({ portal: await portalOfAdmin(req.user.id) });
  })
);

app.use('/api/admin', admin);

// ---------- Portal público: el cliente pide sin cuenta ----------
const pub = express.Router();

async function trackingSnapshot(order: Order): Promise<TrackingSnapshot> {
  const portal = order.adminId ? await portalOfAdmin(order.adminId) : null;
  const moving = order.status === 'accepted' || order.status === 'delivering';
  return {
    order: publicOrder(order),
    portal: portal ?? { slug: '', name: 'Mandaditos', phone: '' },
    driver: moving && order.driverId ? live.position(order.driverId) : null,
  };
}

pub.get(
  '/portals/:slug',
  handle(async (req, res) => {
    const found = await portalBySlug(String(req.params.slug));
    if (!found) {
      res.status(404).json({ error: 'Este link no existe' });
      return;
    }
    res.json({ portal: found.portal });
  })
);

pub.post(
  '/portals/:slug/orders',
  handle(async (req, res) => {
    if (!allowAttempt(`guest-order:${req.ip}`, 20, 60 * 60_000)) {
      res
        .status(429)
        .json({ error: 'Demasiados pedidos seguidos, intenta más tarde' });
      return;
    }
    const found = await portalBySlug(String(req.params.slug));
    if (!found) {
      res.status(404).json({ error: 'Este link no existe' });
      return;
    }
    const { order, trackingToken } = await insertGuestOrder(
      guestOrderSchema.parse(req.body),
      found.adminId
    );
    emitToParties(order, 'order', order);
    res.json({ trackingToken, ...(await trackingSnapshot(order)) });
  })
);

pub.get(
  '/track/:token',
  handle(async (req, res) => {
    const order = await orderByTracking(String(req.params.token));
    if (!order) {
      res.status(404).json({ error: 'Pedido no encontrado' });
      return;
    }
    res.json(await trackingSnapshot(order));
  })
);

pub.post(
  '/track/:token/:action',
  handle(async (req, res) => {
    const action = z
      .enum(['cancel', 'received'])
      .parse(String(req.params.action));
    const order = await guestAction(String(req.params.token), action);
    syncDriverBusy(order);
    if (order.status === 'delivered' && order.driverId) {
      await live.refreshStats(order.driverId);
    }
    emitToParties(order, 'order', order);
    res.json(await trackingSnapshot(order));
  })
);

app.use('/api/public', pub);
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'No encontrado' });
});

// En producción el mismo servidor entrega la app ya compilada
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method === 'GET') {
      res.sendFile(path.join(distDir, 'index.html'));
    } else {
      next();
    }
  });
}

const httpServer = createServer(app);

// =====================================================================
// Tiempo real
// =====================================================================
type Ack = (
  res:
    | { ok: true; order?: Order }
    | { ok: false; error: string; order?: Order | null }
) => void;

const io = new Server(httpServer, { cors: { origin: false } });
const room = (userId: string) => `user:${userId}`;
const groupRoom = (adminId: string) => `group:${adminId}`;

io.use(async (socket, next) => {
  const user = await userByToken(socket.handshake.auth?.token).catch(
    () => null
  );
  if (!user) {
    next(new Error('unauthorized'));
    return;
  }
  socket.data.user = user;
  next();
});

/** Avisa del pedido a quien le toca: cliente, repartidor y el jefe de su grupo */
function emitToParties(
  order: Order,
  event: string,
  payload: unknown,
  extraUserIds: string[] = []
) {
  // Los repartidores a los que se les ofreció también se enteran (p. ej. ya lo tomó otro)
  const rooms = [...extraUserIds, ...dispatcher.offeredTo(order.id)].map(room);
  dispatcher.sync(order);
  if (order.clientId) {
    rooms.push(room(order.clientId));
  }
  if (order.driverId && !order.driverIsBot) {
    rooms.push(room(order.driverId));
  }
  if (order.adminId) {
    rooms.push(groupRoom(order.adminId));
  }
  io.to(rooms).emit(event, payload);
}

function errorText(e: unknown) {
  if (e instanceof RuleError || e instanceof AuthError) {
    return e.message;
  }
  if (e instanceof z.ZodError) {
    return 'Datos inválidos';
  }
  console.error(e);
  return 'Error del servidor';
}

function syncDriverBusy(order: Order, previousDriverId?: string | null) {
  // Quien lo traía antes (lo rechazó o se lo reasignaron) queda libre
  if (
    previousDriverId &&
    previousDriverId !== order.driverId &&
    live.activeOrder.get(previousDriverId) === order.id
  ) {
    live.setActive(previousDriverId, null);
  }
  if (order.driverIsBot || !order.driverId) {
    return;
  }
  const active = order.status === 'accepted' || order.status === 'delivering';
  if (active) {
    live.setActive(order.driverId, order.id);
  } else if (live.activeOrder.get(order.driverId) === order.id) {
    live.setActive(order.driverId, null);
  }
}

io.on('connection', async (socket: Socket) => {
  const user = socket.data.user as UserSession;
  socket.join(room(user.id));
  if (user.role === 'admin') {
    socket.join(groupRoom(user.id));
  }
  socket.emit('init', { ...(await loadForUser(user)), drivers: live.list() });

  // Las acciones de un mismo usuario se procesan en el orden en que llegan
  // (p. ej. "ya lo tengo" y luego "entregado" tocados muy rápido)
  let queue: Promise<void> = Promise.resolve();
  const inOrder =
    <A extends unknown[]>(fn: (...args: A) => Promise<void>) =>
    (...args: A) => {
      queue = queue.then(() => fn(...args)).catch((e) => console.error(e));
    };

  socket.on('driver:update', async (raw, ack?: Ack) => {
    const p = z
      .object({ lat: z.number(), lng: z.number(), online: z.boolean() })
      .safeParse(raw);
    if (user.role !== 'driver' || !p.success) {
      ack?.({ ok: false, error: 'Datos inválidos' });
      return;
    }
    await live.update(user, p.data.lat, p.data.lng, p.data.online);
    ack?.({ ok: true });
  });

  socket.on('driver:offline', () => live.remove(user.id));
  if (user.role === 'driver') {
    // Que le vuelvan a llegar los pedidos abiertos que califiquen
    dispatcher.forgetDriver(user.id);
  }

  socket.on(
    'order:claim',
    inOrder(async (raw: unknown, ack: Ack) => {
      try {
        const order = await claimOrder(claimSchema.parse(raw), user, {
          canClaim: (orderId, driverId) =>
            dispatcher.canClaim(orderId, driverId),
          driverBusyWith: (id) => live.activeOrder.get(id),
        });
        syncDriverBusy(order);
        emitToParties(order, 'order', order);
        ack({ ok: true, order });
      } catch (e) {
        ack({ ok: false, error: errorText(e) });
      }
    })
  );

  socket.on(
    'order:update',
    inOrder(async (raw: unknown, ack: Ack) => {
      let orderId: string | undefined;
      try {
        const data = orderPatchSchema.parse(raw);
        orderId = data.id;
        const order = await applyPatch(data, user, {
          driverBusyWith: (id) => live.activeOrder.get(id),
        });
        syncDriverBusy(order, user.id);
        if (
          !order.driverIsBot &&
          order.driverId &&
          (order.status === 'delivered' || data.patch.rating)
        ) {
          await live.refreshStats(order.driverId);
        }
        // Quien lo cambió también recibe la versión final (p. ej. el repartidor que lo rechazó)
        emitToParties(order, 'order', order, [user.id]);
        ack({ ok: true, order });
      } catch (e) {
        // Regresar el estado real para que el navegador deshaga su cambio optimista
        const current = orderId
          ? await getOrder(orderId).catch(() => null)
          : null;
        ack({ ok: false, error: errorText(e), order: current });
      }
    })
  );

  socket.on(
    'order:assign',
    inOrder(async (raw: unknown, ack: Ack) => {
      try {
        const { order, previousDriverId } = await assignOrder(
          assignSchema.parse(raw),
          user,
          {
            driverBusyWith: (id) => live.activeOrder.get(id),
          }
        );
        syncDriverBusy(order, previousDriverId);
        // El repartidor anterior también recibe el cambio (así desaparece de su lista)
        emitToParties(
          order,
          'order',
          order,
          previousDriverId ? [previousDriverId] : []
        );
        ack({ ok: true, order });
      } catch (e) {
        ack({ ok: false, error: errorText(e) });
      }
    })
  );

  socket.on(
    'message:send',
    inOrder(async (raw: unknown, ack: Ack) => {
      try {
        const { message, order } = await insertMessage(
          messageSchema.parse(raw),
          user
        );
        emitToParties(order, 'message', message);
        ack({ ok: true });
      } catch (e) {
        ack({ ok: false, error: errorText(e) });
      }
    })
  );

  socket.on('disconnect', async () => {
    const others = await io.in(room(user.id)).fetchSockets();
    if (user.role === 'driver' && others.length === 0) {
      live.remove(user.id);
    }
  });
});

// Lista de repartidores en vivo: se manda a todos como máximo una vez por segundo
setInterval(() => {
  live.pruneStale();
  dispatcher.tick(live, (driverId, order) =>
    io.to(room(driverId)).emit('order', order)
  );
  if (live.dirty) {
    live.dirty = false;
    io.emit('drivers', live.list());
  }
}, 1000);

httpServer.listen(PORT, () => {
  console.log(`Mandaditos server en http://localhost:${PORT}`);
});
