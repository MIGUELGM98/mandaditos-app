<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import MapView from '@/components/map/MapView.vue';
import OrderSummary from '@/components/orders/OrderSummary.vue';
import OrderTimeline from '@/components/orders/OrderTimeline.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import StarRating from '@/components/ui/StarRating.vue';
import StatusBadge from '@/components/ui/StatusBadge.vue';
import { appConfig } from '@/config/app.config';
import { backend } from '@/services/backend.service';
import { useDriverStore, useRealtimeStore, useSessionStore } from '@/store';
import type { LatLng } from '@/types';
import { colorFor, firstName } from '@/utils/format';
import { distanceM, formatDistance, formatEta } from '@/utils/geo';
import { clientHeadline, driverHeadline, isActive } from '@/utils/order';

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const rt = useRealtimeStore();
const driverStore = useDriverStore();

const mapRef = ref<InstanceType<typeof MapView> | null>(null);
const order = computed(() => rt.orderById(String(route.params.id)));
const asDriver = computed(
  () => !!order.value && order.value.driverId === session.user?.id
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
  const live = rt.driverById(o.driverId);
  return [
    {
      id: o.driverId,
      name: o.driverName,
      vehicle: o.driverVehicle,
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

const headline = computed(() =>
  order.value
    ? asDriver.value
      ? driverHeadline(order.value)
      : clientHeadline(order.value)
    : ''
);
const other = computed(() => {
  const o = order.value;
  if (!o) {
    return null;
  }
  return asDriver.value
    ? { id: o.clientId, name: o.clientName, sub: 'Cliente' }
    : { id: o.driverId, name: o.driverName, sub: o.driverVehicle };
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

function rate(n: number) {
  if (order.value) {
    backend.updateOrder(order.value.id, { rating: n });
  }
}

async function accept() {
  if (order.value) {
    await driverStore.accept(order.value);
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
        :me="asDriver ? null : session.location"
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
        @click="router.push(asDriver ? '/driver' : '/client')"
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
        <StatusBadge :status="order.status" />
      </div>

      <!-- Contacto -->
      <div
        v-if="other"
        class="mt-4 flex items-center gap-3 rounded-2xl bg-surface p-3"
      >
        <AppAvatar
          :name="other.name"
          :color="colorFor(other.id)"
          :moto="!asDriver"
        />
        <div class="min-w-0 flex-1">
          <div class="truncate font-semibold">{{ other.name }}</div>
          <div class="truncate text-xs text-ink-soft">{{ other.sub }}</div>
        </div>
        <RouterLink
          :to="`/orders/${order.id}/chat`"
          class="relative flex h-11 items-center gap-1.5 rounded-xl bg-white px-3.5 text-sm font-semibold shadow-card"
        >
          💬 Chat
          <span
            v-if="unread"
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
              :loading="driverStore.routing"
              @click="accept"
            >
              Aceptar
            </AppButton>
          </div>
          <AppButton
            v-else-if="order.status === 'accepted'"
            size="lg"
            block
            :loading="driverStore.routing"
            @click="driverStore.pickedUp(order)"
          >
            Ya tengo el pedido · ir con {{ firstName(order.clientName) }}
          </AppButton>
          <AppButton
            v-else-if="order.status === 'delivering'"
            variant="success"
            size="lg"
            block
            @click="driverStore.deliver(order)"
          >
            Marcar como entregado
          </AppButton>
          <p
            v-if="
              isActive(order) &&
              order.status !== 'pending' &&
              driverStore.source === 'sim'
            "
            class="text-center text-xs text-ink-mute"
          >
            Modo simulado: tu moto avanza sola por la ruta. Cámbialo a GPS en el
            inicio.
          </p>
        </template>

        <template v-else>
          <AppButton
            v-if="order.status === 'pending' || order.status === 'accepted'"
            variant="danger"
            block
            @click="cancel"
          >
            Cancelar pedido
          </AppButton>
          <AppButton
            v-if="order.status === 'rejected'"
            size="lg"
            block
            @click="router.push('/client')"
          >
            Buscar otro repartidor
          </AppButton>
          <div
            v-if="order.status === 'delivered'"
            class="rounded-2xl bg-primary-soft p-4 text-center"
          >
            <div class="font-semibold">
              {{
                order.rating
                  ? '¡Gracias por calificar!'
                  : `¿Cómo te fue con ${firstName(order.driverName)}?`
              }}
            </div>
            <div class="mt-2 flex justify-center">
              <StarRating
                :model-value="order.rating"
                :readonly="!!order.rating"
                @update:model-value="rate"
              />
            </div>
          </div>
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
