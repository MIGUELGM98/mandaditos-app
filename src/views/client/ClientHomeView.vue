<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import DriverListItem from '@/components/drivers/DriverListItem.vue';
import BottomNav from '@/components/layout/BottomNav.vue';
import MapView from '@/components/map/MapView.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { useRealtimeStore, useSessionStore } from '@/store';
import { firstName } from '@/utils/format';
import {
  distanceM,
  formatDistance,
  formatEta,
  roadDistanceM,
} from '@/utils/geo';
import { clientHeadline, isActive } from '@/utils/order';

const session = useSessionStore();
const rt = useRealtimeStore();
const router = useRouter();

const mapRef = ref<InstanceType<typeof MapView> | null>(null);
const selectedId = ref<string | null>(null);
const center = computed(() => session.location ?? appConfig.city.center);

const nearby = computed(() =>
  rt.liveDrivers
    .map((d) => ({ driver: d, distance: roadDistanceM(center.value, d) }))
    .filter(
      (x) => distanceM(center.value, x.driver) <= appConfig.search.radiusM
    )
    .sort(
      (a, b) =>
        Number(a.driver.busy) - Number(b.driver.busy) || a.distance - b.distance
    )
);
const available = computed(
  () => nearby.value.filter((x) => !x.driver.busy).length
);
const selected = computed(
  () => nearby.value.find((x) => x.driver.id === selectedId.value) ?? null
);

const activeOrder = computed(() =>
  session.user ? (rt.ordersOf(session.user.id).find(isActive) ?? null) : null
);

function select(id: string) {
  selectedId.value = selectedId.value === id ? null : id;
  const d = rt.driverById(id);
  if (selectedId.value && d) {
    mapRef.value?.fitPoints([center.value, d], 320);
  }
}

function recenter() {
  mapRef.value?.flyTo(center.value, appConfig.map.defaultZoom);
}

function logout() {
  session.logout();
  router.push('/');
}

onMounted(() => session.locate());
watch(
  () => session.location,
  (p) => p && mapRef.value?.flyTo(p)
);
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="relative flex-1 overflow-hidden">
      <MapView
        ref="mapRef"
        :center="center"
        :me="session.location"
        :drivers="nearby.map((x) => x.driver)"
        :selected-id="selectedId"
        controls-bottom="42%"
        @select-driver="select"
        @map-click="selectedId = null"
      />

      <!-- Encabezado flotante -->
      <div class="absolute inset-x-3 top-3 z-[500] space-y-2">
        <div class="card flex items-center gap-3 px-3.5 py-3">
          <AppAvatar
            :name="session.user?.name ?? '?'"
            color="#1F2430"
            :size="38"
          />
          <div class="min-w-0 flex-1">
            <div class="font-bold">
              Hola, {{ firstName(session.user?.name ?? '') }} 👋
            </div>
            <div class="truncate text-xs text-ink-soft">
              📍
              {{
                session.locationSource === 'gps'
                  ? 'Tu ubicación actual'
                  : appConfig.city.name
              }}
            </div>
          </div>
          <button
            type="button"
            class="text-xs font-semibold text-ink-mute hover:text-alert"
            @click="logout"
          >
            Salir
          </button>
        </div>
        <RouterLink
          v-if="activeOrder"
          :to="`/orders/${activeOrder.id}`"
          class="flex items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-card"
        >
          <span class="relative flex h-2.5 w-2.5">
            <span
              class="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-light"
            />
            <span
              class="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary"
            />
          </span>
          <span class="flex-1 truncate text-sm font-semibold">{{
            clientHeadline(activeOrder)
          }}</span>
          <span class="text-sm">Ver →</span>
        </RouterLink>
      </div>

      <button
        type="button"
        class="fab absolute bottom-[calc(42%+12px)] right-3 z-[500]"
        aria-label="Centrar"
        @click="recenter"
      >
        ◎
      </button>

      <!-- Hoja inferior -->
      <div
        class="sheet absolute inset-x-0 bottom-0 z-[500] flex h-[42%] flex-col"
      >
        <div class="sheet-handle" />
        <template v-if="selected">
          <div class="px-4 pb-4">
            <DriverListItem
              :driver="selected.driver"
              :distance="selected.distance"
              selected
              @select="selectedId = null"
            />
            <p class="mt-2 px-1 text-xs text-ink-soft">
              Llega a ti en ~{{ formatEta(selected.distance) }} ({{
                formatDistance(selected.distance)
              }}). Le mandas lo que necesitas y él lo consigue y te lo trae.
            </p>
            <div class="mt-3 grid grid-cols-[auto_1fr] gap-2">
              <AppButton variant="ghost" @click="selectedId = null"
                >Ver todos</AppButton
              >
              <AppButton
                :disabled="selected.driver.busy || !!activeOrder"
                @click="router.push(`/client/request/${selected.driver.id}`)"
              >
                {{
                  selected.driver.busy
                    ? 'Está ocupado'
                    : activeOrder
                      ? 'Ya tienes un pedido activo'
                      : `Pedirle a ${firstName(selected.driver.name)}`
                }}
              </AppButton>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="flex items-baseline justify-between px-5 pb-2">
            <h2 class="text-lg font-bold">Repartidores cerca</h2>
            <span class="text-xs font-semibold text-success"
              >{{ available }} disponibles</span
            >
          </div>
          <div class="scroll-area flex-1 px-2 pb-3">
            <DriverListItem
              v-for="x in nearby"
              :key="x.driver.id"
              :driver="x.driver"
              :distance="x.distance"
              @select="select(x.driver.id)"
            />
            <p
              v-if="!nearby.length"
              class="px-4 py-6 text-center text-sm text-ink-mute"
            >
              Buscando repartidores cerca de ti…
            </p>
          </div>
        </template>
      </div>
    </div>
    <BottomNav />
  </div>
</template>
