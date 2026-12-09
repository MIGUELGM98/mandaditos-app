<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import BottomNav from '@/components/layout/BottomNav.vue';
import MapView from '@/components/map/MapView.vue';
import OfferCard from '@/components/orders/OfferCard.vue';
import RequestCard from '@/components/orders/RequestCard.vue';
import AppButton from '@/components/ui/AppButton.vue';
import OnlineSwitch from '@/components/ui/OnlineSwitch.vue';
import { appConfig } from '@/config/app.config';
import { useDriverStore, useSessionStore } from '@/store';
import type { Driver, Order } from '@/types';
import { colorFor, firstName, formatMoney } from '@/utils/format';
import { driverHeadline } from '@/utils/order';

const session = useSessionStore();
const driver = useDriverStore();
const router = useRouter();
const mapRef = ref<InstanceType<typeof MapView> | null>(null);

const online = computed({
  get: () => driver.online,
  set: (v: boolean) => driver.setOnline(v),
});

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
      online: driver.online,
      busy: !driver.online,
      lastSeen: Date.now(),
      isBot: false,
      avatarColor: colorFor(u.id),
      ...p,
    },
  ];
});

const active = computed(() => driver.activeOrder);
const center = computed(
  () => driver.position ?? session.location ?? appConfig.city.center
);

// Centrar en mí la primera vez que tengo ubicación
const stopFirstFix = watch(
  () => driver.position,
  (p) => {
    if (p) {
      mapRef.value?.flyTo(p, 15);
      stopFirstFix();
    }
  }
);

async function claim(o: Order) {
  if (await driver.claim(o)) {
    router.push(`/driver/nav/${o.id}`);
  }
}

async function accept(o: Order) {
  await driver.accept(o);
  router.push(`/driver/nav/${o.id}`);
}

function logout() {
  if (
    active.value &&
    !window.confirm(
      'Tienes un pedido en curso. Si cierras sesión dejarás de compartir tu ubicación hasta que vuelvas a entrar. ¿Salir de todos modos?'
    )
  ) {
    return;
  }
  driver.stop();
  session.logout();
  router.push('/');
}
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="relative flex-1 overflow-hidden">
      <MapView
        ref="mapRef"
        :center="center"
        :drivers="me"
        :selected-id="session.user?.id"
        :pickup="active?.status === 'accepted' ? active.pickup : null"
        :dropoff="active?.dropoff ?? null"
        :route="active?.route ?? null"
        controls-bottom="40%"
      />

      <div class="absolute inset-x-3 top-3 z-[500] space-y-2">
        <div class="card px-4 py-3">
          <div class="flex items-center gap-3">
            <div class="min-w-0 flex-1">
              <div class="font-bold">
                {{ firstName(session.user?.name ?? '') }} ·
                {{ session.user?.vehicle }}
              </div>
              <div
                class="text-xs font-semibold"
                :class="driver.online ? 'text-success' : 'text-ink-mute'"
              >
                {{
                  driver.online
                    ? 'En línea · los clientes te ven en el mapa'
                    : 'Desconectado'
                }}
              </div>
            </div>
            <OnlineSwitch v-model="online" />
            <button
              type="button"
              class="text-xs font-semibold text-ink-mute hover:text-alert"
              @click="logout"
            >
              Salir
            </button>
          </div>
          <div
            class="mt-3 grid grid-cols-3 gap-2 border-t border-gray-100 pt-3 text-center"
          >
            <div>
              <div class="text-[11px] text-ink-mute">Hoy</div>
              <div class="font-bold">
                {{ formatMoney(driver.earningsToday) }}
              </div>
            </div>
            <div>
              <div class="text-[11px] text-ink-mute">Entregas</div>
              <div class="font-bold">{{ driver.deliveredToday.length }}</div>
            </div>
            <div>
              <div class="text-[11px] text-ink-mute">Ubicación</div>
              <div
                class="mt-0.5 inline-flex rounded-full bg-surface p-0.5 text-[11px] font-semibold"
              >
                <button
                  v-for="s in [
                    { v: 'sim', t: 'Demo' },
                    { v: 'gps', t: 'GPS' },
                  ] as const"
                  :key="s.v"
                  type="button"
                  class="rounded-full px-2 py-0.5"
                  :class="
                    driver.source === s.v
                      ? 'bg-ink text-white'
                      : 'text-ink-soft'
                  "
                  @click="driver.setSource(s.v)"
                >
                  {{ s.t }}
                </button>
              </div>
            </div>
          </div>
          <p v-if="driver.gpsError" class="field-error text-center">
            {{ driver.gpsError }}
          </p>
        </div>
      </div>

      <button
        type="button"
        class="fab absolute bottom-[calc(40%+12px)] right-3 z-[500]"
        aria-label="Centrar"
        @click="driver.position && mapRef?.flyTo(driver.position, 15)"
      >
        ◎
      </button>

      <div
        class="sheet scroll-area absolute inset-x-0 bottom-0 z-[500] h-[40%] px-4 pb-4"
      >
        <div class="sheet-handle" />

        <div v-if="active" class="mb-3 rounded-2xl bg-ink p-4 text-white">
          <div
            class="text-xs font-semibold uppercase tracking-wide text-white/60"
          >
            Pedido en curso · {{ active.code }}
          </div>
          <div class="mt-0.5 text-lg font-bold">
            {{ driverHeadline(active) }}
          </div>
          <p class="truncate text-sm text-white/80">
            {{
              active.status === 'accepted'
                ? `🏪 ${active.pickup?.label}`
                : `🏠 ${active.dropoff.label}`
            }}
          </p>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <AppButton
              variant="ghost"
              @click="router.push(`/orders/${active.id}`)"
              >Ver detalle</AppButton
            >
            <AppButton @click="router.push(`/driver/nav/${active.id}`)"
              >🧭 Navegar</AppButton
            >
          </div>
        </div>

        <div
          v-if="driver.online && driver.offers.length"
          class="mb-3 space-y-3"
        >
          <h2 class="text-sm font-bold uppercase tracking-wide text-ink-mute">
            Pedidos disponibles ({{ driver.offers.length }})
          </h2>
          <OfferCard
            v-for="o in driver.offers"
            :key="o.id"
            :order="o"
            :from="driver.position"
            :disabled="!!active"
            :loading="driver.claiming === o.id"
            @claim="claim(o)"
            @dismiss="driver.dismiss(o)"
          />
        </div>

        <div v-if="driver.incoming.length" class="space-y-3">
          <RequestCard
            v-for="o in driver.incoming"
            :key="o.id"
            :order="o"
            :from="driver.position"
            :disabled="!!active"
            @accept="accept(o)"
            @reject="driver.reject(o)"
          />
        </div>

        <div
          v-else-if="!active && !(driver.online && driver.offers.length)"
          class="py-4 text-center"
        >
          <div class="text-3xl">{{ driver.online ? '📡' : '😴' }}</div>
          <div class="mt-1 font-semibold">
            {{ driver.online ? 'Esperando pedidos…' : 'Estás desconectado' }}
          </div>
          <p class="mx-auto mt-1 max-w-[280px] text-xs text-ink-mute">
            {{
              driver.online
                ? 'Los pedidos nuevos te aparecen aquí: primero a los que están cerca de donde se recoge, luego a todos. El primero que lo toma se lo queda.'
                : 'Actívate para recibir pedidos.'
            }}
          </p>
        </div>
      </div>
    </div>
    <BottomNav />
  </div>
</template>
