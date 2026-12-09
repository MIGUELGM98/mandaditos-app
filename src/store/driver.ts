import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { appConfig } from '@/config/app.config';
import { backend } from '@/services/backend.service';
import { getRoute } from '@/services/routing.service';
import { PathMover } from '@/simulation/path-mover';
import type { LatLng, Order } from '@/types';
import { colorFor, isToday } from '@/utils/format';
import { kmhToMps, randomPointAround } from '@/utils/geo';
import { useRealtimeStore } from './realtime';
import { useSessionStore } from './session';

export type PositionSource = 'sim' | 'gps';

/**
 * Lado del repartidor (pestaña actual): publica su ubicación cada segundo,
 * acepta/rechaza solicitudes y avanza el pedido. En modo "sim" la moto se
 * mueve sola por la ruta; en modo "gps" usa la ubicación real del teléfono.
 */
export const useDriverStore = defineStore('driver', () => {
  const session = useSessionStore();
  const rt = useRealtimeStore();

  const online = ref(true);
  const position = ref<LatLng | null>(null);
  const source = ref<PositionSource>('sim');
  const routing = ref(false);
  const gpsError = ref<string | null>(null);

  let mover: PathMover | null = null;
  let moverOrderId: string | null = null;
  let timer: number | undefined;
  let watchId: number | null = null;
  let publishedId: string | null = null;

  const myOrders = computed(() => {
    const id = session.user?.id;
    return id ? rt.orders.filter((o) => o.driverId === id) : [];
  });
  const incoming = computed(() =>
    myOrders.value
      .filter((o) => o.status === 'pending')
      .sort((a, b) => a.createdAt - b.createdAt)
  );
  const activeOrder = computed(
    () =>
      myOrders.value.find(
        (o) => o.status === 'accepted' || o.status === 'delivering'
      ) ?? null
  );
  const deliveredToday = computed(() =>
    myOrders.value.filter(
      (o) => o.status === 'delivered' && isToday(o.updatedAt)
    )
  );
  const earningsToday = computed(() =>
    deliveredToday.value.reduce((sum, o) => sum + o.fee, 0)
  );

  function publish() {
    const u = session.user;
    if (!u || u.role !== 'driver' || !position.value) {
      return;
    }
    publishedId = u.id;
    backend.upsertDriver({
      id: u.id,
      name: u.name,
      vehicle: u.vehicle ?? 'Moto',
      rating: 5,
      trips: myOrders.value.filter((o) => o.status === 'delivered').length,
      online: online.value,
      busy: !!activeOrder.value,
      lastSeen: Date.now(),
      isBot: false,
      avatarColor: colorFor(u.id),
      lat: position.value.lat,
      lng: position.value.lng,
    });
  }

  function tick() {
    const active = activeOrder.value;
    if (moverOrderId && active?.id !== moverOrderId) {
      mover = null;
      moverOrderId = null;
    }
    // Recargó a medio pedido: continuar la ruta guardada desde su inicio
    if (
      !mover &&
      active?.route?.length &&
      moverOrderId !== active.id &&
      !routing.value
    ) {
      position.value = active.route[0];
      mover = new PathMover(active.route);
      moverOrderId = active.id;
    }
    if (source.value === 'sim' && mover && !mover.done) {
      const dt = (appConfig.sim.tickMs / 1000) * appConfig.sim.timeScale;
      position.value = mover.advance(kmhToMps(appConfig.sim.jobSpeedKmh) * dt);
    }
    publish();
  }

  const goOffline = () => {
    if (publishedId) {
      backend.removeDriver(publishedId);
    }
  };

  async function start() {
    if (timer) {
      return;
    }
    const loc = await session.locate();
    if (!position.value) {
      position.value = randomPointAround(loc, 300, 1200);
    }
    timer = window.setInterval(tick, appConfig.sim.tickMs);
    window.addEventListener('beforeunload', goOffline);
    publish();
  }

  function stop() {
    window.clearInterval(timer);
    timer = undefined;
    stopGps();
    window.removeEventListener('beforeunload', goOffline);
    goOffline();
    publishedId = null;
    mover = null;
    moverOrderId = null;
    position.value = null;
  }

  function stopGps() {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
  }

  function setSource(next: PositionSource) {
    source.value = next;
    gpsError.value = null;
    stopGps();
    if (next === 'gps') {
      if (!('geolocation' in navigator)) {
        gpsError.value = 'Este navegador no tiene GPS';
        source.value = 'sim';
        return;
      }
      watchId = navigator.geolocation.watchPosition(
        (p) => {
          position.value = { lat: p.coords.latitude, lng: p.coords.longitude };
        },
        () => {
          gpsError.value = 'No se pudo leer tu ubicación';
          source.value = 'sim';
          stopGps();
        },
        { enableHighAccuracy: true, maximumAge: 2000 }
      );
    }
  }

  function setOnline(value: boolean) {
    online.value = value;
    publish();
  }

  async function startLeg(orderId: string, target: LatLng) {
    if (!position.value) {
      return;
    }
    routing.value = true;
    try {
      const path = await getRoute(position.value, target);
      backend.updateOrder(orderId, { route: path });
      mover = new PathMover(path);
      moverOrderId = orderId;
    } finally {
      routing.value = false;
    }
  }

  async function accept(order: Order) {
    if (activeOrder.value) {
      return;
    }
    backend.updateOrder(order.id, { status: 'accepted' });
    backend.sendMessage(
      order.id,
      session.user!.id,
      session.user!.name,
      order.pickup
        ? '¡Hola! Ya acepté tu pedido, voy por él 🛵'
        : '¡Hola! Ya acepté, voy a conseguir tu pedido 🛵'
    );
    if (order.pickup) {
      await startLeg(order.id, order.pickup);
    } else {
      backend.updateOrder(order.id, { route: null });
    }
    publish();
  }

  function reject(order: Order) {
    backend.updateOrder(order.id, { status: 'rejected' });
  }

  async function pickedUp(order: Order) {
    backend.updateOrder(order.id, { status: 'delivering' });
    await startLeg(order.id, order.dropoff);
  }

  function deliver(order: Order) {
    backend.updateOrder(order.id, { status: 'delivered', route: null });
    mover = null;
    moverOrderId = null;
    publish();
  }

  return {
    online,
    position,
    source,
    routing,
    gpsError,
    myOrders,
    incoming,
    activeOrder,
    deliveredToday,
    earningsToday,
    start,
    stop,
    setSource,
    setOnline,
    accept,
    reject,
    pickedUp,
    deliver,
  };
});
