/**
 * Repartidores simulados para la demo. Corren solo en la pestaña del cliente:
 * deambulan por la ciudad, aceptan (o rechazan) pedidos, siguen la ruta real
 * hasta la tienda y luego hasta el cliente, y contestan el chat.
 */
import { appConfig } from '@/config/app.config';
import { backend, type BackendSnapshot } from '@/services/backend.service';
import { getRoute } from '@/services/routing.service';
import type { Driver, LatLng, Order } from '@/types';
import { colorFor } from '@/utils/format';
import {
  distanceM,
  etaMinutes,
  kmhToMps,
  randomPointAround,
  roadDistanceM,
} from '@/utils/geo';
import { isActive } from '@/utils/order';
import { PathMover } from './path-mover';

const NAMES = [
  'Juan Pérez',
  'Carlos Ramírez',
  'Luis Hernández',
  'Toño García',
  'Ricardo Flores',
  'Pepe Martínez',
  'Daniel Cruz',
  'Óscar Morales',
  'Lupita Reyes',
  'Fer Castillo',
];
const VEHICLES = [
  'Italika FT150 · roja',
  'Honda Cargo 150 · negra',
  'Yamaha FZ · azul',
  'Italika DS150 · gris',
  'Vento Workman · blanca',
  'Suzuki GN125 · negra',
];

type Phase = 'toPickup' | 'shopping' | 'toDropoff';

interface Bot {
  driver: Driver;
  mover: PathMover | null;
  job: { orderId: string; phase: Phase } | null;
}

const hash = (s: string) => {
  let h = 0;
  for (const c of s) {
    h = (h * 31 + c.charCodeAt(0)) >>> 0;
  }
  return h;
};

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const later = (ms: number, fn: () => void) => window.setTimeout(fn, ms);

export class BotEngine {
  private bots: Bot[] = [];
  private center: LatLng = appConfig.city.center;
  private timer: number | undefined;
  private unsubscribe: (() => void) | null = null;
  private seenMessages = new Set<string>();
  private startedAt = 0;
  private decided = new Set<string>();

  constructor(
    private readonly clientId: string,
    private readonly onChange: (drivers: Driver[]) => void
  ) {}

  start(center: LatLng) {
    if (this.timer) {
      return;
    }
    this.center = center;
    for (let i = 0; i < appConfig.bots.count; i++) {
      const pos = randomPointAround(center, 250, appConfig.bots.spawnRadiusM);
      this.bots.push(this.makeBot(`bot-${this.clientId}-${i}`, pos));
    }
    this.startedAt = Date.now();
    this.unsubscribe = backend.subscribe((s) => this.onData(s));
    this.timer = window.setInterval(() => this.tick(), appConfig.sim.tickMs);
    this.emit();
  }

  stop() {
    window.clearInterval(this.timer);
    this.timer = undefined;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.bots = [];
    this.emit();
  }

  private makeBot(id: string, pos: LatLng): Bot {
    const h = hash(id);
    return {
      driver: {
        id,
        name: NAMES[h % NAMES.length],
        vehicle: VEHICLES[h % VEHICLES.length],
        rating: Math.round((4.5 + (h % 6) / 10) * 10) / 10,
        trips: 40 + (h % 900),
        online: true,
        busy: false,
        lastSeen: Date.now(),
        isBot: true,
        avatarColor: colorFor(id),
        ...pos,
      },
      mover: null,
      job: null,
    };
  }

  private emit() {
    this.onChange(
      this.bots.map((b) => ({ ...b.driver, lastSeen: Date.now() }))
    );
  }

  private say(bot: Bot, orderId: string, text: string) {
    backend.sendMessage(orderId, bot.driver.id, bot.driver.name, text);
  }

  private freshOrder(id: string): Order | undefined {
    return backend.snapshot().orders.find((o) => o.id === id);
  }

  /** Si la página se recargó, el bot del pedido ya no existe: se recrea */
  private ensureBot(order: Order): Bot {
    let bot = this.bots.find((b) => b.driver.id === order.driverId);
    if (!bot) {
      const near =
        order.route?.[0] ?? randomPointAround(order.dropoff, 800, 1500);
      bot = this.makeBot(order.driverId, near);
      this.bots.push(bot);
    }
    return bot;
  }

  private onData(s: BackendSnapshot) {
    const mine = s.orders.filter(
      (o) => o.driverIsBot && o.clientId === this.clientId
    );

    for (const order of mine) {
      const bot = this.ensureBot(order);

      if (order.status === 'pending' && !this.decided.has(order.id)) {
        this.decided.add(order.id);
        later(2500 + Math.random() * 2500, () => this.decide(bot, order.id));
      } else if (
        isActive(order) &&
        order.status !== 'pending' &&
        bot.job?.orderId !== order.id
      ) {
        // Reanudar después de recargar
        this.decided.add(order.id);
        bot.driver.busy = true;
        if (order.status === 'accepted') {
          bot.job = { orderId: order.id, phase: 'toPickup' };
          this.leg(
            bot,
            order.id,
            order.pickup ?? randomPointAround(bot.driver, 300, 800)
          );
        } else {
          bot.job = { orderId: order.id, phase: 'toDropoff' };
          this.leg(bot, order.id, order.dropoff);
        }
      } else if (!isActive(order) && bot.job?.orderId === order.id) {
        this.release(bot);
      }
    }

    for (const msg of s.messages) {
      if (this.seenMessages.has(msg.id)) {
        continue;
      }
      this.seenMessages.add(msg.id);
      if (msg.createdAt < this.startedAt) {
        continue; // mensajes viejos (llegan al reconectar): no contestar
      }
      const order = mine.find((o) => o.id === msg.orderId);
      if (order && msg.senderId !== order.driverId) {
        const bot = this.ensureBot(order);
        later(1500 + Math.random() * 2000, () =>
          this.reply(bot, order.id, msg.text)
        );
      }
    }
  }

  private decide(bot: Bot, orderId: string) {
    const order = this.freshOrder(orderId);
    if (!order || order.status !== 'pending') {
      return;
    }
    if (bot.job || Math.random() > appConfig.bots.acceptRate) {
      backend.updateOrder(orderId, { status: 'rejected' });
      return;
    }
    bot.job = { orderId, phase: 'toPickup' };
    bot.driver.busy = true;
    backend.updateOrder(orderId, { status: 'accepted' });
    this.say(
      bot,
      orderId,
      order.pickup
        ? `¡Hola! Soy ${bot.driver.name.split(' ')[0]}, ya voy por tu pedido 🛵`
        : `¡Hola! Soy ${bot.driver.name.split(' ')[0]}, voy a la tienda más cercana por tu pedido 🛵`
    );
    // Sin lugar de recogida: el bot elige una "tienda" cerca de él
    const target = order.pickup ?? randomPointAround(bot.driver, 300, 900);
    this.leg(bot, orderId, target);
  }

  private async leg(bot: Bot, orderId: string, target: LatLng) {
    bot.mover = null;
    const path = await getRoute(
      { lat: bot.driver.lat, lng: bot.driver.lng },
      target
    );
    if (bot.job?.orderId !== orderId) {
      return;
    }
    bot.mover = new PathMover(path);
    backend.updateOrder(orderId, { route: path });
  }

  private release(bot: Bot) {
    bot.job = null;
    bot.mover = null;
    bot.driver.busy = false;
  }

  private arrive(bot: Bot) {
    const job = bot.job;
    if (!job) {
      return;
    }
    const order = this.freshOrder(job.orderId);
    if (!order || !isActive(order)) {
      this.release(bot);
      return;
    }
    if (job.phase === 'toPickup') {
      job.phase = 'shopping';
      this.say(
        bot,
        order.id,
        'Ya estoy en el lugar, consiguiendo tu pedido 🛍️'
      );
      later(6000, () => {
        const o = this.freshOrder(job.orderId);
        if (!o || !isActive(o) || bot.job !== job) {
          return;
        }
        job.phase = 'toDropoff';
        backend.updateOrder(o.id, { status: 'delivering' });
        this.say(bot, o.id, '¡Listo! Ya tengo tu pedido, voy en camino 🛵💨');
        this.leg(bot, o.id, o.dropoff);
      });
    } else if (job.phase === 'toDropoff') {
      backend.updateOrder(order.id, { status: 'delivered', route: null });
      this.say(bot, order.id, 'Ya llegué, aquí afuera te espero 👋');
      bot.driver.trips++;
      this.release(bot);
    }
  }

  private reply(bot: Bot, orderId: string, text: string) {
    const order = this.freshOrder(orderId);
    if (!order) {
      return;
    }
    const t = text.toLowerCase();
    let answer: string;
    if (/gracias|grax/.test(t)) {
      answer = '¡De nada! Para eso estamos 🙌';
    } else if (/d[oó]nde|tard|falta|llegas|cu[aá]nto tiempo/.test(t)) {
      const target =
        order.status === 'delivering'
          ? order.dropoff
          : (order.pickup ?? order.dropoff);
      const min = etaMinutes(roadDistanceM(bot.driver, target));
      answer = isActive(order)
        ? `Voy en camino, calculo unos ${min} min 👍`
        : 'Ya te entregué, ¡que lo disfrutes!';
    } else if (/cu[aá]nto|precio|cuesta|cobr/.test(t)) {
      answer = 'Te mando foto del ticket, todo dentro de tu presupuesto 🧾';
    } else if (/no hay|cambi|otro|otra/.test(t)) {
      answer = 'Sale, si no lo encuentro te escribo antes de cambiarlo.';
    } else {
      answer = pick([
        '¡Va, enterado! 👍',
        'Sale, sin problema.',
        'Ok, lo tomo en cuenta 👌',
      ]);
    }
    this.say(bot, orderId, answer);
  }

  private wander(bot: Bot) {
    const pos = { lat: bot.driver.lat, lng: bot.driver.lng };
    let target = randomPointAround(pos, 250, 700);
    if (distanceM(target, this.center) > appConfig.bots.wanderRadiusM) {
      target = randomPointAround(this.center, 200, appConfig.bots.spawnRadiusM);
    }
    // Trayecto en "L" para que parezca que sigue las calles
    bot.mover = new PathMover([pos, { lat: pos.lat, lng: target.lng }, target]);
  }

  private tick() {
    const dt = (appConfig.sim.tickMs / 1000) * appConfig.sim.timeScale;
    for (const bot of this.bots) {
      if (bot.mover) {
        const speed = bot.job
          ? appConfig.sim.jobSpeedKmh
          : appConfig.sim.wanderSpeedKmh;
        const p = bot.mover.advance(kmhToMps(speed) * dt);
        bot.driver.lat = p.lat;
        bot.driver.lng = p.lng;
        if (bot.mover.done) {
          bot.mover = null;
          this.arrive(bot);
        }
      } else if (!bot.job) {
        this.wander(bot);
      }
    }
    this.emit();
  }
}
