<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import MapView from '@/components/map/MapView.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { externalNav, formatEtaSeconds } from '@/services/navigation';
import { useDriverStore, useRealtimeStore, useSessionStore } from '@/store';
import { legTarget } from '@/store/driver';
import type { Driver } from '@/types';
import { colorFor, firstName, formatMoney, formatTime } from '@/utils/format';
import { formatDistance } from '@/utils/geo';

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const rt = useRealtimeStore();
const driver = useDriverStore();

const order = computed(() => rt.orderById(String(route.params.id)));
const mine = computed(
  () => !!order.value && order.value.driverId === session.user?.id
);
const navigating = computed(
  () =>
    mine.value &&
    (order.value?.status === 'accepted' || order.value?.status === 'delivering')
);
const target = computed(() => (order.value ? legTarget(order.value) : null));
const goingToPickup = computed(() => order.value?.status === 'accepted');
const progress = computed(() =>
  driver.nav?.orderId === order.value?.id ? driver.progress : null
);
const arrived = computed(
  () => !!progress.value && progress.value.remainingM < 40
);

// ---- Mapa: seguir al repartidor hasta que mueva el mapa con el dedo ----
const mapRef = ref<InstanceType<typeof MapView> | null>(null);
const following = ref(true);
const follow = computed(() => (following.value ? driver.position : null));

function recenter() {
  following.value = true;
  if (driver.position) {
    mapRef.value?.flyTo(driver.position, 17);
  }
}

const me = computed<Driver[]>(() => {
  const u = session.user;
  const p = driver.position;
  if (!u || !p) {
    return [];
  }
  return [
    {
      id: u.id,
      name: u.name,
      vehicle: u.vehicle ?? 'Moto',
      rating: 5,
      trips: 0,
      online: true,
      busy: false,
      lastSeen: Date.now(),
      isBot: false,
      avatarColor: colorFor(u.id),
      ...p,
    },
  ];
});

// Primera vez: acercar a la moto
let zoomed = false;
watch(
  () => driver.position,
  (p) => {
    if (p && !zoomed) {
      zoomed = true;
      window.setTimeout(() => mapRef.value?.flyTo(p, 17), 50);
    }
  },
  { immediate: true }
);

const arrivalTime = computed(() =>
  progress.value ? formatTime(Date.now() + progress.value.etaS * 1000) : ''
);
const links = computed(() => (target.value ? externalNav(target.value) : null));
const phoneDigits = computed(
  () => order.value?.customerPhone?.replace(/\D/g, '') ?? ''
);

// ---- Voz: anuncia el siguiente giro (se puede silenciar) ----
const MUTE_KEY = 'mandaditos.nav.muted';
const muted = ref(localStorage.getItem(MUTE_KEY) === '1');
const canSpeak = 'speechSynthesis' in window;
const spoken = new Set<string>();

function say(text: string) {
  if (muted.value || !canSpeak) {
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'es-MX';
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

function toggleMute() {
  muted.value = !muted.value;
  localStorage.setItem(MUTE_KEY, muted.value ? '1' : '0');
  if (muted.value && canSpeak) {
    window.speechSynthesis.cancel();
  }
}

watch(
  () => [progress.value?.next, progress.value?.toNextM] as const,
  ([next, toNext]) => {
    if (!next || toNext === undefined || !navigating.value) {
      return;
    }
    const id = `${driver.nav?.orderId}:${driver.nav?.path.length}:${next.pathIndex}`;
    if (!spoken.has(`${id}:far`)) {
      spoken.add(`${id}:far`);
      say(
        toNext > 60
          ? `En ${formatDistance(toNext).replace('km', 'kilómetros').replace(' m', ' metros')}, ${next.text}`
          : next.text
      );
    } else if (toNext < 50 && !spoken.has(`${id}:near`)) {
      spoken.add(`${id}:near`);
      say(`Ahora, ${next.text}`);
    }
  }
);

watch(arrived, (now) => {
  if (now) {
    say(
      goingToPickup.value
        ? 'Llegaste al punto de recoger'
        : 'Llegaste al punto de entrega'
    );
  }
});

onBeforeUnmount(() => canSpeak && window.speechSynthesis.cancel());

// ---- Acciones ----
function pickedUp() {
  if (order.value) {
    driver.pickedUp(order.value);
  }
}

function deliver() {
  if (
    order.value &&
    window.confirm(`¿Entregaste el pedido a ${order.value.clientName}?`)
  ) {
    driver.deliver(order.value);
  }
}
</script>

<template>
  <div
    v-if="!order || !mine"
    class="flex h-full flex-col items-center justify-center gap-3 bg-white p-6 text-center"
  >
    <div class="text-4xl">🔎</div>
    <p class="text-ink-soft">Este pedido ya no es tuyo.</p>
    <AppButton @click="router.push('/driver')">Ir al inicio</AppButton>
  </div>

  <div v-else class="relative h-full overflow-hidden bg-ink">
    <MapView
      ref="mapRef"
      :center="driver.position ?? target ?? appConfig.city.center"
      :zoom="17"
      :drivers="me"
      :pickup="goingToPickup ? order.pickup : null"
      :dropoff="order.dropoff"
      :route="navigating ? (progress?.remainingPath ?? null) : null"
      route-variant="nav"
      :follow="navigating ? follow : null"
      controls-bottom="230px"
      @user-move="following = false"
    />

    <!-- Siguiente indicación -->
    <div class="absolute inset-x-3 top-3 z-[600] space-y-2">
      <div
        v-if="navigating"
        class="flex items-center gap-3 rounded-2xl bg-emerald-700 p-3 text-white shadow-card"
      >
        <button
          type="button"
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-lg"
          aria-label="Regresar"
          @click="router.push('/driver')"
        >
          ←
        </button>
        <template v-if="arrived">
          <div class="text-4xl leading-none">📍</div>
          <div class="min-w-0 flex-1 text-lg font-bold leading-tight">
            {{
              goingToPickup
                ? 'Llegaste a recoger'
                : `Llegaste con ${firstName(order.clientName)}`
            }}
          </div>
        </template>
        <template v-else-if="progress?.next">
          <div class="w-12 text-center text-4xl font-bold leading-none">
            {{ progress.next.icon }}
          </div>
          <div class="min-w-0 flex-1">
            <div class="text-2xl font-extrabold leading-none">
              {{ formatDistance(progress.toNextM) }}
            </div>
            <div
              class="mt-0.5 line-clamp-2 text-sm font-semibold text-white/90"
            >
              {{ progress.next.text }}
            </div>
          </div>
        </template>
        <div v-else class="min-w-0 flex-1 font-semibold">
          {{ driver.routing ? 'Calculando la ruta más corta…' : 'Preparando…' }}
        </div>
        <button
          v-if="canSpeak"
          type="button"
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-lg"
          :aria-label="muted ? 'Activar voz' : 'Silenciar voz'"
          @click="toggleMute"
        >
          {{ muted ? '🔇' : '🔊' }}
        </button>
      </div>
      <p
        v-if="navigating && driver.nav?.straight"
        class="rounded-xl bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900"
      >
        No se pudo calcular la ruta por calles; se muestra en línea recta. Usa
        Google Maps o Waze.
      </p>
    </div>

    <button
      v-if="navigating && !following"
      type="button"
      class="fab absolute bottom-[244px] right-3 z-[600] w-auto px-4 text-sm font-semibold"
      @click="recenter"
    >
      ◎ Centrar
    </button>

    <!-- Hoja inferior -->
    <div class="sheet absolute inset-x-0 bottom-0 z-[600] px-4 pb-4 pt-3">
      <template v-if="navigating">
        <div class="flex items-baseline gap-2">
          <span class="text-2xl font-extrabold text-emerald-700">
            {{ progress ? formatEtaSeconds(progress.etaS) : '—' }}
          </span>
          <span v-if="progress" class="text-sm text-ink-soft">
            {{ formatDistance(progress.remainingM) }} · llegas
            {{ arrivalTime }}
          </span>
        </div>
        <div class="mt-1 flex items-start gap-2 text-sm">
          <span class="text-lg leading-5">{{
            goingToPickup ? '🏪' : '🏠'
          }}</span>
          <div class="min-w-0 flex-1">
            <div class="text-xs font-semibold uppercase text-ink-mute">
              {{ goingToPickup ? 'Recoger' : `Entregar a ${order.clientName}` }}
              · {{ order.code }} · {{ formatMoney(order.fee) }}
            </div>
            <div class="truncate font-semibold">
              {{ (goingToPickup ? order.pickup : order.dropoff)?.label }}
            </div>
            <div
              v-if="order.description"
              class="truncate text-xs text-ink-soft"
            >
              📝 {{ order.description }}
            </div>
          </div>
        </div>

        <div
          class="mt-3 grid grid-cols-4 gap-2 text-center text-[11px] font-semibold"
        >
          <a
            v-if="phoneDigits"
            :href="`tel:${phoneDigits}`"
            class="rounded-xl bg-surface py-2"
            >📞<br />Llamar</a
          >
          <a
            v-if="phoneDigits"
            :href="`https://wa.me/52${phoneDigits}`"
            target="_blank"
            rel="noopener"
            class="rounded-xl bg-surface py-2"
            >💬<br />WhatsApp</a
          >
          <a
            v-if="links"
            :href="links.google"
            target="_blank"
            rel="noopener"
            class="rounded-xl bg-surface py-2"
            >🗺️<br />Google</a
          >
          <a
            v-if="links"
            :href="links.waze"
            target="_blank"
            rel="noopener"
            class="rounded-xl bg-surface py-2"
            >🚙<br />Waze</a
          >
        </div>

        <AppButton
          v-if="goingToPickup"
          class="mt-3"
          size="lg"
          block
          @click="pickedUp"
        >
          Ya tengo el pedido · ir a entregar
        </AppButton>
        <AppButton
          v-else
          class="mt-3"
          variant="success"
          size="lg"
          block
          @click="deliver"
        >
          Marcar como entregado
        </AppButton>
        <p
          v-if="driver.source === 'sim'"
          class="mt-2 text-center text-[11px] text-ink-mute"
        >
          Modo demo: tu moto avanza sola. Cambia a GPS en el inicio para usar tu
          ubicación real.
        </p>
      </template>

      <div v-else class="space-y-3 py-2 text-center">
        <div class="text-4xl">
          {{ order.status === 'delivered' ? '✅' : '⚠️' }}
        </div>
        <div class="text-lg font-bold">
          {{
            order.status === 'delivered'
              ? '¡Pedido entregado! Buen trabajo'
              : order.status === 'cancelled'
                ? 'Este pedido se canceló'
                : 'Este pedido aún no está en camino'
          }}
        </div>
        <AppButton block size="lg" @click="router.push('/driver')">
          Volver al inicio
        </AppButton>
      </div>
    </div>
  </div>
</template>
