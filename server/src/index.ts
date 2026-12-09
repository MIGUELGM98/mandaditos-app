import express from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import type { Order, UserSession } from '../../src/types/index.ts';
import { createUser, verifyToken } from './auth.ts';
import { migrate, pool } from './db.ts';
import { LiveDrivers } from './drivers.ts';
import {
  activeOrderIdsByDriver,
  applyPatch,
  getOrder,
  insertMessage,
  insertOrder,
  loadForUser,
  messageSchema,
  newOrderSchema,
  orderPatchSchema,
  RuleError,
} from './orders.ts';

const PORT = Number(process.env.PORT ?? 4531);
const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(here, '../../dist');

await migrate();
const live = new LiveDrivers();
for (const [driverId, orderId] of await activeOrderIdsByDriver()) {
  live.setActive(driverId, orderId);
}

// ---------- HTTP ----------
const app = express();
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (_req, res) => {
  await pool.query('select 1');
  res.json({ ok: true });
});

const sessionSchema = z.object({
  name: z.string().trim().min(2).max(40),
  role: z.enum(['client', 'driver']),
  vehicle: z.string().trim().max(40).optional(),
});

app.post('/api/session', async (req, res) => {
  const parsed = sessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos inválidos' });
    return;
  }
  const { name, role, vehicle } = parsed.data;
  res.json(await createUser(name, role, vehicle));
});

// En producción el mismo servidor entrega la app ya compilada
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      res.sendFile(path.join(distDir, 'index.html'));
    } else {
      next();
    }
  });
}

const httpServer = createServer(app);

// ---------- Tiempo real ----------
type Ack = (
  res:
    | { ok: true; order?: Order }
    | { ok: false; error: string; order?: Order | null }
) => void;

const io = new Server(httpServer, { cors: { origin: false } });
const userOf = (s: Socket) => s.data.user as UserSession;
const room = (userId: string) => `user:${userId}`;

io.use(async (socket, next) => {
  const { userId, token } = socket.handshake.auth ?? {};
  const user = await verifyToken(userId, token).catch(() => null);
  if (!user) {
    next(new Error('unauthorized'));
    return;
  }
  socket.data.user = user;
  next();
});

function broadcastOrder(order: Order) {
  const target = io.to(room(order.clientId));
  (order.driverIsBot ? target : target.to(room(order.driverId))).emit(
    'order',
    order
  );
}

function errorText(e: unknown) {
  if (e instanceof RuleError) {
    return e.message;
  }
  if (e instanceof z.ZodError) {
    return 'Datos inválidos';
  }
  console.error(e);
  return 'Error del servidor';
}

io.on('connection', async (socket) => {
  const user = userOf(socket);
  socket.join(room(user.id));
  const mine = await loadForUser(user.id);
  socket.emit('init', { ...mine, drivers: live.list() });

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

  socket.on('order:create', async (raw, ack: Ack) => {
    try {
      const input = newOrderSchema.parse(raw);
      const order = await insertOrder(input, user, {
        driverAvailable: (id) => live.isAvailable(id),
      });
      broadcastOrder(order);
      ack({ ok: true, order });
    } catch (e) {
      ack({ ok: false, error: errorText(e) });
    }
  });

  socket.on('order:update', async (raw, ack: Ack) => {
    let orderId: string | undefined;
    try {
      const data = orderPatchSchema.parse(raw);
      orderId = data.id;
      const order = await applyPatch(data, user, {
        driverBusyWith: (id) => live.activeOrder.get(id),
      });
      if (!order.driverIsBot) {
        const active =
          order.status === 'accepted' || order.status === 'delivering';
        if (active) {
          live.setActive(order.driverId, order.id);
        } else if (live.activeOrder.get(order.driverId) === order.id) {
          live.setActive(order.driverId, null);
        }
        if (order.status === 'delivered' || data.patch.rating) {
          await live.refreshStats(order.driverId);
        }
      }
      broadcastOrder(order);
      ack({ ok: true, order });
    } catch (e) {
      // Regresar el estado real para que el navegador deshaga su cambio optimista
      const current = orderId
        ? await getOrder(orderId).catch(() => null)
        : null;
      ack({ ok: false, error: errorText(e), order: current });
    }
  });

  socket.on('message:send', async (raw, ack: Ack) => {
    try {
      const { message, order } = await insertMessage(
        messageSchema.parse(raw),
        user
      );
      const target = io.to(room(order.clientId));
      (order.driverIsBot ? target : target.to(room(order.driverId))).emit(
        'message',
        message
      );
      ack({ ok: true });
    } catch (e) {
      ack({ ok: false, error: errorText(e) });
    }
  });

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
  if (live.dirty) {
    live.dirty = false;
    io.emit('drivers', live.list());
  }
}, 1000);

httpServer.listen(PORT, () => {
  console.log(`Mandaditos server en http://localhost:${PORT}`);
});
