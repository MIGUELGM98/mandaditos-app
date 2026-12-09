import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { appConfig } from '@/config/app.config';
import { backend } from '@/services/backend.service';
import { getNavRoute, navProgress, type NavRoute } from '@/services/navigation';
import { PathMover } from '@/simulation/path-mover';
import type { LatLng, Order } from '@/types';
import { colorFor, isToday } from '@/utils/format';
import { distanceM, kmhToMps, randomPointAround } from '@/utils/geo';
import { useRealtimeStore } from './realtime';
import { useSessionStore } from './session';

export type PositionSource = 'sim' | 'gps';

const SOURCE_KEY = 'mandaditos.driver.source';
/** Metros fuera de la línea para considerar que se salió de la ruta */
const OFF_ROUTE_M = 45;
/** No recalcular más seguido que esto */
const REROUTE_EVERY_MS = 8000;

type ActiveNav = NavRoute & { orderId: string; target: LatLng };

/** A dónde tiene que ir ahora el repartidor con este pedido */
export function legTarget(o: Order): LatLng | null {
  if (o.status === 'accepted') {
    return o.pickup ?? o.dropoff;
  }
  if (o.status === 'delivering') {
    return o.dropoff;
  }
  return null;
}

/**
 * Lado del repartidor (pestaña actual): publica su ubicación cada segundo,
 * acepta/rechaza pedidos y lo guía con navegación paso a paso. En modo "sim"
 * la moto avanza sola por la ruta (para probar); en "gps" usa el teléfono.
 */
export const useDriverStore = defineStore('driver', () => {
  const session = useSessionStore();
  const rt = useRealtimeStore();

  const online = ref(true);
  const position = ref<LatLng | null>(null);
  const source = ref<PositionSource>(
    localStorage.getItem(SOURCE_KEY) === 'gps' ? 'gps' : 'sim'
  );
  const routing = ref(false);
  const gpsError = ref<string | null>(null);
  const nav = ref<ActiveNav | null>(null);

  let mover: PathMover | null = null;
  let timer: number | undefined;
  let watchId: number | null = null;
  let publishedId: string | null = null;
  let routedAt = 0;
  let offRouteTicks = 0;
  let resumed = false;

  const myOrders = computed(() => {
    const id = session.user?.id;
    return id ? rt.orders.filter((o) => o.driverId === id) : [];
  });
  /** Pedidos sin dueño que el servidor me ofreció (cerca de mí o ya abiertos a todos) */
  const dismissed = ref(new Set<string>());
  const claiming = ref<string | null>(null);
  const offers = computed(() =>
    rt.orders
      .filter(
        (o) =>
          o.status === 'pending' &&
          !o.driverId &&
          o.adminId === session.user?.adminId &&
          !dismissed.value.has(o.id)
      )
      .sort((a, b) => a.createdAt - b.createdAt)
  );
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

  /** Cuánto falta, siguiente giro, etc. (se recalcula con cada posición) */
  const progress = computed(() =>
    nav.value && position.value ? navProgress(nav.value, position.value) : null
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

  /** Calcula la ruta desde donde estoy hasta el objetivo y la comparte con el pedido */
  async function routeTo(orderId: string, target: LatLng) {
    if (!position.value || routing.value) {
      return;
    }
    routing.value = true;
    try {
      const route = await getNavRoute(position.value, target);
      // Mientras calculaba pudo cambiar el pedido
      if (activeOrder.value?.id !== orderId) {
        return;
      }
      nav.value = { ...route, orderId, target };
      mover = new PathMover(route.path);
      routedAt = Date.now();
      offRouteTicks = 0;
      backend.updateOrder(orderId, { route: route.path });
    } finally {
      routing.value = false;
    }
  }

  function tick() {
    const active = activeOrder.value;
    const target = active ? legTarget(active) : null;

    if (!active || !target) {
      nav.value = null;
      mover = null;
    } else if (
      !routing.value &&
      (nav.value?.orderId !== active.id ||
        distanceM(nav.value.target, target) > 1)
    ) {
      // Recargó a medio pedido en modo simulado: seguir desde donde iba la ruta guardada
      if (
        !resumed &&
        !nav.value &&
        source.value === 'sim' &&
        active.route?.length
      ) {
        position.value = active.route[0];
      }
      resumed = true;
      void routeTo(active.id, target);
    }

    if (source.value === 'sim' && mover && !mover.done) {
      const dt = (appConfig.sim.tickMs / 1000) * appConfig.sim.timeScale;
      position.value = mover.advance(kmhToMps(appConfig.sim.jobSpeedKmh) * dt);
    }

    // GPS: si se salió de la ruta, recalcular (como Waze)
    const p = progress.value;
    if (active && target && p && source.value === 'gps' && !routing.value) {
      offRouteTicks = p.offRouteM > OFF_ROUTE_M ? offRouteTicks + 1 : 0;
      if (offRouteTicks >= 3 && Date.now() - routedAt > REROUTE_EVERY_MS) {
        void routeTo(active.id, target);
      }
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
    if (source.value === 'gps') {
      setSource('gps');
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
    nav.value = null;
    resumed = false;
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
    localStorage.setItem(SOURCE_KEY, next);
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
    } else if (nav.value && position.value) {
      // Simulado: avanzar desde aquí por una ruta nueva
      const active = activeOrder.value;
      const target = active ? legTarget(active) : null;
      if (active && target) {
        void routeTo(active.id, target);
      }
    }
  }

  function setOnline(value: boolean) {
    online.value = value;
    publish();
  }

  async function accept(order: Order) {
    if (activeOrder.value) {
      return;
    }
    backend.updateOrder(order.id, { status: 'accepted' });
    publish();
  }

  /** Tomar un pedido de la lista; true si me lo quedé */
  async function claim(order: Order): Promise<boolean> {
    if (activeOrder.value || claiming.value) {
      return false;
    }
    claiming.value = order.id;
    const ok = await backend.claimOrder(order.id);
    claiming.value = null;
    if (ok) {
      publish();
    }
    return ok;
  }

  function dismiss(order: Order) {
    dismissed.value = new Set([...dismissed.value, order.id]);
  }

  function reject(order: Order) {
    // Al rechazarlo vuelve a la lista general; a mí ya no me lo muestres
    dismiss(order);
    backend.updateOrder(order.id, { status: 'rejected' });
  }

  function pickedUp(order: Order) {
    backend.updateOrder(order.id, { status: 'delivering' });
  }

  function deliver(order: Order) {
    backend.updateOrder(order.id, { status: 'delivered', route: null });
    nav.value = null;
    mover = null;
    publish();
  }

  return {
    online,
    position,
    source,
    routing,
    gpsError,
    nav,
    progress,
    myOrders,
    offers,
    claiming,
    incoming,
    activeOrder,
    deliveredToday,
    earningsToday,
    start,
    stop,
    setSource,
    setOnline,
    accept,
    claim,
    dismiss,
    reject,
    pickedUp,
    deliver,
  };
});
