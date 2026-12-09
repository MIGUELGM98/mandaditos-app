<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import MapView from '@/components/map/MapView.vue';
import OrderSummary from '@/components/orders/OrderSummary.vue';
import OrderTimeline from '@/components/orders/OrderTimeline.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import StatusBadge from '@/components/ui/StatusBadge.vue';
import { appConfig } from '@/config/app.config';
import { backend } from '@/services/backend.service';
import {
  useAdminStore,
  useDriverStore,
  useRealtimeStore,
  useSessionStore,
} from '@/store';
import type { LatLng } from '@/types';
import { colorFor, formatPhone } from '@/utils/format';
import { distanceM, formatDistance, formatEta } from '@/utils/geo';
import { adminHeadline, driverHeadline, isActive } from '@/utils/order';

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const rt = useRealtimeStore();
const driverStore = useDriverStore();
const adminStore = useAdminStore();
const asAdmin = computed(() => session.isAdmin);

const mapRef = ref<InstanceType<typeof MapView> | null>(null);
const order = computed(() => rt.orderById(String(route.params.id)));
const asDriver = computed(
  () => !!order.value?.driverId && order.value.driverId === session.user?.id
);

// El repartidor con el pedido en curso va directo a la navegación
watch(
  () => [asDriver.value, order.value?.status] as const,
  ([mine, status]) => {
    if (mine && (status === 'accepted' || status === 'delivering')) {
      router.replace(`/driver/nav/${order.value!.id}`);
    }
  },
  { immediate: true }
);

/** Posición del repartidor: la mía si soy él, si no la que llega en tiempo real */
const driverPos = computed<LatLng | null>(() => {
  if (!order.value) {
    return null;
  }
  if (asDriver.value) {
    return driverStore.position;
  }
  const d = rt.driverById(order.value.driverId);
  return d ? { lat: d.lat, lng: d.lng } : null;
});

const driverMarker = computed(() => {
  const o = order.value;
  const p = driverPos.value;
  if (!o || !p || !isActive(o)) {
    return [];
  }
  if (!o.driverId) {
    return [];
  }
  const live = rt.driverById(o.driverId);
  return [
    {
      id: o.driverId,
      name: o.driverName ?? 'Repartidor',
      vehicle: o.driverVehicle ?? 'Moto',
      rating: live?.rating ?? 5,
      trips: live?.trips ?? 0,
      online: true,
      busy: false,
      lastSeen: Date.now(),
      isBot: o.driverIsBot,
      avatarColor: live?.avatarColor ?? colorFor(o.driverId),
      ...p,
    },
  ];
});

/** Hacia dónde va ahora el repartidor */
const legTarget = computed<LatLng | null>(() => {
  const o = order.value;
  if (!o || !isActive(o)) {
    return null;
  }
  if (o.status === 'delivering') {
    return o.dropoff;
  }
  return o.route?.[o.route.length - 1] ?? o.pickup ?? null;
});
const legDistance = computed(() =>
  driverPos.value && legTarget.value
    ? distanceM(driverPos.value, legTarget.value) * appConfig.sim.roadFactor
    : null
);
const arrived = computed(
  () => legDistance.value !== null && legDistance.value < 80
);

const headline = computed(() => {
  const o = order.value;
  if (!o) {
    return '';
  }
  return asDriver.value ? driverHeadline(o) : adminHeadline(o);
});

/** A quién contactar: el cliente por teléfono; el jefe también ve al repartidor */
const contacts = computed(() => {
  const o = order.value;
  if (!o) {
    return [];
  }
  const client = {
    id: o.clientId ?? `guest-${o.id}`,
    name: o.clientName,
    sub: o.customerPhone ? formatPhone(o.customerPhone) : 'Cliente',
    moto: false,
    phone: o.customerPhone,
    chat: !!o.clientId,
  };
  const list = asAdmin.value || asDriver.value ? [client] : [];
  if (asAdmin.value && o.driverId) {
    const phone = adminStore.drivers.find((d) => d.id === o.driverId)?.phone;
    list.unshift({
      id: o.driverId,
      name: o.driverName ?? 'Repartidor',
      sub: o.driverVehicle ?? 'Moto',
      moto: true,
      phone: phone ?? null,
      chat: false,
    });
  }
  return list;
});

// ---- Jefe de grupo: reasignar ----
const reassignTo = ref('');
const assigning = ref(false);
const canReassign = computed(
  () =>
    asAdmin.value &&
    !!order.value &&
    !order.value.driverIsBot &&
    ['pending', 'accepted', 'rejected'].includes(order.value.status)
);
const unassigned = computed(() => !!order.value && !order.value.driverId);
const reassignOptions = computed(() =>
  adminStore.monitored.filter(
    (d) => d.active && d.id !== order.value?.driverId && d.state !== 'busy'
  )
);

async function reassign() {
  if (!order.value || !reassignTo.value) {
    return;
  }
  assigning.value = true;
  const ok = await backend.assignOrder(order.value.id, reassignTo.value);
  assigning.value = false;
  if (ok) {
    reassignTo.value = '';
  }
}

function adminAdvance(status: 'delivering' | 'delivered') {
  if (order.value) {
    backend.updateOrder(
      order.value.id,
      status === 'delivered' ? { status, route: null } : { status }
    );
  }
}

onMounted(() => {
  if (asAdmin.value && !adminStore.loaded) {
    adminStore.refresh();
  }
});
const unread = computed(() =>
  order.value && session.user
    ? rt.unreadFor(
        order.value.id,
        session.user.id,
        session.lastRead[order.value.id] ?? 0
      )
    : 0
);

// Encuadrar el mapa cuando cambia el estado
watch(
  () =>
    [
      order.value?.status,
      !!driverPos.value,
      order.value?.route?.length,
    ] as const,
  () => {
    const o = order.value;
    if (!o) {
      return;
    }
    window.setTimeout(
      () =>
        mapRef.value?.fitPoints(
          [driverPos.value, o.pickup, o.dropoff, ...(o.route ?? []).slice(-1)],
          90
        ),
      50
    );
  },
  { immediate: true }
);

function cancel() {
  if (order.value && window.confirm('¿Cancelar este pedido?')) {
    backend.updateOrder(order.value.id, { status: 'cancelled', route: null });
  }
}

async function accept() {
  if (order.value) {
    await driverStore.accept(order.value);
    router.push(`/driver/nav/${order.value.id}`);
  }
}
</script>

<template>
  <div
    v-if="!order"
    class="flex h-full flex-col items-center justify-center gap-3 bg-white p-6 text-center"
  >
    <div class="text-4xl">🔎</div>
    <p class="text-ink-soft">No encontramos este pedido.</p>
    <AppButton @click="router.push(session.homeRoute)">Ir al inicio</AppButton>
  </div>

  <div v-else class="relative flex h-full flex-col">
    <div class="absolute inset-x-0 top-0 h-[52%]">
      <MapView
        ref="mapRef"
        :center="order.dropoff"
        :me="asDriver || asAdmin ? null : session.location"
        :drivers="driverMarker"
        :pickup="order.pickup"
        :dropoff="order.dropoff"
        :route="isActive(order) ? order.route : null"
        controls-bottom="12%"
      />
      <button
        type="button"
        class="fab absolute left-3 top-3 z-[500]"
        aria-label="Regresar"
        @click="router.push(session.homeRoute)"
      >
        ←
      </button>
      <div
        class="absolute right-3 top-3 z-[500] rounded-full bg-white px-3 py-1.5 text-xs font-bold shadow-card"
      >
        {{ order.code }}
      </div>
    </div>

    <div
      class="sheet scroll-area absolute inset-x-0 bottom-0 top-[46%] z-[600] px-4 pb-6"
    >
      <div class="sheet-handle" />

      <div class="flex items-start justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold leading-tight">{{ headline }}</h1>
          <p v-if="legDistance !== null" class="mt-0.5 text-sm text-ink-soft">
            {{
              arrived
                ? 'Ya está en el punto 📍'
                : `${formatEta(legDistance)} · ${formatDistance(legDistance)}`
            }}
            <span
              v-if="
                order.status === 'accepted' && !order.pickup && !order.route
              "
            >
              · buscando la tienda</span
            >
          </p>
        </div>
        <StatusBadge :status="order.status" :unassigned="unassigned" />
      </div>

      <!-- Contacto -->
      <div
        v-for="(c, i) in contacts"
        :key="c.id"
        class="mt-3 flex items-center gap-3 rounded-2xl bg-surface p-3"
        :class="i === 0 && 'mt-4'"
      >
        <AppAvatar :name="c.name" :color="colorFor(c.id)" :moto="c.moto" />
        <div class="min-w-0 flex-1">
          <div class="truncate font-semibold">{{ c.name }}</div>
          <div class="truncate text-xs text-ink-soft">{{ c.sub }}</div>
        </div>
        <template v-if="c.phone">
          <a
            :href="`tel:${c.phone}`"
            class="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-lg shadow-card"
            aria-label="Llamar"
            >📞</a
          >
          <a
            :href="`https://wa.me/52${c.phone}`"
            target="_blank"
            rel="noopener"
            class="flex h-11 items-center rounded-xl bg-white px-3 text-sm font-semibold shadow-card"
            >WhatsApp</a
          >
        </template>
        <RouterLink
          v-else-if="c.chat"
          :to="`/orders/${order.id}/chat`"
          class="relative flex h-11 items-center gap-1.5 rounded-xl bg-white px-3.5 text-sm font-semibold shadow-card"
        >
          💬 Chat
          <span
            v-if="unread && !asAdmin"
            class="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] text-white"
            >{{ unread }}</span
          >
        </RouterLink>
      </div>

      <!-- Acciones -->
      <div class="mt-4 space-y-2">
        <template v-if="asDriver">
          <div v-if="order.status === 'pending'" class="grid grid-cols-2 gap-2">
            <AppButton
              variant="danger"
              size="lg"
              @click="driverStore.reject(order)"
              >Rechazar</AppButton
            >
            <AppButton
              variant="success"
              size="lg"
              :disabled="!!driverStore.activeOrder"
              @click="accept"
            >
              Aceptar
            </AppButton>
          </div>
          <AppButton
            v-else-if="isActive(order)"
            size="lg"
            block
            @click="router.push(`/driver/nav/${order.id}`)"
          >
            🧭 Navegar
          </AppButton>
        </template>

        <template v-else-if="asAdmin">
          <div
            v-if="canReassign"
            class="space-y-2 rounded-2xl border border-gray-200 p-3"
          >
            <label class="label" for="reassign">
              {{
                unassigned
                  ? 'Asignar a un repartidor'
                  : order.status === 'rejected'
                    ? 'Pasar el pedido a otro repartidor'
                    : 'Reasignar a otro repartidor'
              }}
            </label>
            <select id="reassign" v-model="reassignTo" class="input">
              <option value="" disabled>Elige repartidor…</option>
              <option v-for="d in reassignOptions" :key="d.id" :value="d.id">
                {{ d.name }} ·
                {{ d.state === 'online' ? 'disponible' : 'desconectado' }}
              </option>
            </select>
            <AppButton
              block
              :disabled="!reassignTo"
              :loading="assigning"
              @click="reassign"
            >
              {{ unassigned ? 'Asignar' : 'Reasignar' }}
            </AppButton>
            <p v-if="!reassignOptions.length" class="text-xs text-ink-mute">
              No hay otros repartidores libres en tu grupo.
            </p>
          </div>
          <AppButton
            v-if="order.status === 'accepted'"
            variant="ghost"
            block
            @click="adminAdvance('delivering')"
          >
            Marcar que ya tiene el pedido
          </AppButton>
          <AppButton
            v-if="order.status === 'delivering'"
            variant="success"
            block
            @click="adminAdvance('delivered')"
          >
            Marcar como entregado
          </AppButton>
          <AppButton
            v-if="isActive(order)"
            variant="danger"
            block
            @click="cancel"
          >
            Cancelar pedido
          </AppButton>
          <p class="text-center text-xs text-ink-mute">
            Vista de jefe de grupo
          </p>
        </template>
      </div>

      <section class="mt-5">
        <h2
          class="mb-3 text-sm font-bold uppercase tracking-wide text-ink-mute"
        >
          Seguimiento
        </h2>
        <OrderTimeline :order="order" :as-driver="asDriver" />
      </section>

      <section class="mt-5">
        <h2
          class="mb-3 text-sm font-bold uppercase tracking-wide text-ink-mute"
        >
          Detalle
        </h2>
        <OrderSummary :order="order" />
      </section>
    </div>
  </div>
</template>
