import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api } from '@/services/backend.service';
import type { Driver, GroupDriver, LatLng, Portal } from '@/types';
import { colorFor } from '@/utils/format';
import { useRealtimeStore } from './realtime';
import { useSessionStore } from './session';

export type DriverState = 'online' | 'busy' | 'offline' | 'inactive';

export interface MonitoredDriver extends GroupDriver {
  state: DriverState;
  /** Posición en vivo si está conectado; si no, la última conocida */
  position: (LatLng & { at: number }) | null;
}

/** Panel del administrador: su grupo de repartidores */
export const useAdminStore = defineStore('admin', () => {
  const session = useSessionStore();
  const rt = useRealtimeStore();

  const drivers = ref<GroupDriver[]>([]);
  /** Su link para clientes */
  const portal = ref<Portal | null>(null);
  const loading = ref(false);
  const loaded = ref(false);
  const error = ref<string | null>(null);

  const call = <T>(
    path: string,
    options: { method?: string; body?: unknown } = {}
  ) => api<T>(`/admin${path}`, { ...options, token: session.token });

  async function refresh() {
    loading.value = true;
    error.value = null;
    try {
      const [d, p] = await Promise.all([
        call<{ drivers: GroupDriver[] }>('/drivers'),
        portal.value
          ? Promise.resolve({ portal: portal.value })
          : call<{ portal: Portal | null }>('/portal'),
      ]);
      drivers.value = d.drivers;
      portal.value = p.portal;
      loaded.value = true;
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      loading.value = false;
    }
  }

  function upsertLocal(driver: GroupDriver) {
    const i = drivers.value.findIndex((d) => d.id === driver.id);
    drivers.value =
      i >= 0
        ? drivers.value.map((d) => (d.id === driver.id ? driver : d))
        : [...drivers.value, driver];
  }

  async function createDriver(input: {
    name: string;
    phone: string;
    vehicle: string;
    password: string;
  }) {
    const { driver } = await call<{ driver: GroupDriver }>('/drivers', {
      body: input,
    });
    upsertLocal(driver);
    return driver;
  }

  async function updateDriver(
    id: string,
    patch: Partial<{
      name: string;
      vehicle: string;
      active: boolean;
      password: string;
    }>
  ) {
    const { driver } = await call<{ driver: GroupDriver }>(`/drivers/${id}`, {
      method: 'PATCH',
      body: patch,
    });
    upsertLocal(driver);
    return driver;
  }

  /** Mezcla los datos del grupo con lo que llega en vivo por el socket */
  const monitored = computed<MonitoredDriver[]>(() =>
    drivers.value.map((d) => {
      const live = rt.realDrivers.find((x) => x.id === d.id && x.online);
      const activeOrder = rt.orders.find(
        (o) =>
          o.driverId === d.id &&
          (o.status === 'accepted' || o.status === 'delivering')
      );
      const state: DriverState = !d.active
        ? 'inactive'
        : live
          ? activeOrder || live.busy
            ? 'busy'
            : 'online'
          : 'offline';
      return {
        ...d,
        state,
        activeOrderId: activeOrder?.id ?? (live ? null : d.activeOrderId),
        position: live
          ? { lat: live.lat, lng: live.lng, at: live.lastSeen }
          : d.lastPosition,
      };
    })
  );

  /** Para pintarlos en el mapa (los desconectados se ven deslavados) */
  const mapDrivers = computed<Driver[]>(() =>
    monitored.value
      .filter((d) => d.position && d.state !== 'inactive')
      .map((d) => ({
        id: d.id,
        name: d.name,
        vehicle: d.vehicle,
        rating: d.rating,
        trips: d.trips,
        online: d.state !== 'offline',
        busy: d.state === 'offline',
        lastSeen: d.position!.at,
        isBot: false,
        avatarColor: colorFor(d.id),
        lat: d.position!.lat,
        lng: d.position!.lng,
      }))
  );

  function reset() {
    drivers.value = [];
    portal.value = null;
    loaded.value = false;
  }

  return {
    drivers,
    portal,
    loading,
    loaded,
    error,
    monitored,
    mapDrivers,
    refresh,
    createDriver,
    updateDriver,
    reset,
  };
});
