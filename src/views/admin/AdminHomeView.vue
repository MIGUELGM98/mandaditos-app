<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import AssignCard from '@/components/admin/AssignCard.vue';
import GroupDriverRow from '@/components/admin/GroupDriverRow.vue';
import BottomNav from '@/components/layout/BottomNav.vue';
import MapView from '@/components/map/MapView.vue';
import OrderListItem from '@/components/orders/OrderListItem.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { useAdminStore, useRealtimeStore, useSessionStore } from '@/store';
import { firstName, formatMoney, isToday } from '@/utils/format';
import { isActive, needsDriver } from '@/utils/order';

const session = useSessionStore();
const rt = useRealtimeStore();
const admin = useAdminStore();
const router = useRouter();

const mapRef = ref<InstanceType<typeof MapView> | null>(null);
const selectedId = ref<string | null>(null);

const toAssign = computed(() =>
  rt.orders.filter(needsDriver).sort((a, b) => a.createdAt - b.createdAt)
);
const activeOrders = computed(() =>
  rt.orders
    .filter((o) => isActive(o) && !needsDriver(o))
    .sort((a, b) => b.createdAt - a.createdAt)
);

// ---- Link para clientes ----
const portalUrl = computed(() =>
  admin.portal ? `${window.location.origin}/${admin.portal.slug}` : ''
);
const copied = ref(false);
async function copyLink() {
  await navigator.clipboard?.writeText(portalUrl.value).catch(() => undefined);
  copied.value = true;
  window.setTimeout(() => (copied.value = false), 2000);
}
const shareText = computed(() =>
  encodeURIComponent(
    `¡Hola! Haz tu pedido aquí y síguelo en tiempo real: ${portalUrl.value}`
  )
);
const deliveredToday = computed(() =>
  rt.orders.filter((o) => o.status === 'delivered' && isToday(o.updatedAt))
);
const stats = computed(() => {
  const list = admin.monitored.filter((d) => d.active);
  return [
    {
      label: 'En línea',
      value: `${list.filter((d) => d.state === 'online' || d.state === 'busy').length}/${list.length}`,
    },
    {
      label: 'Pedidos activos',
      value: String(activeOrders.value.length + toAssign.value.length),
    },
    { label: 'Entregas hoy', value: String(deliveredToday.value.length) },
    {
      label: 'Envíos hoy',
      value: formatMoney(
        deliveredToday.value.reduce((sum, o) => sum + o.fee, 0)
      ),
    },
  ];
});

const sortedDrivers = computed(() => {
  const rank = { busy: 0, online: 1, offline: 2, inactive: 3 } as const;
  return [...admin.monitored].sort((a, b) => rank[a.state] - rank[b.state]);
});

const center = computed(
  () => admin.mapDrivers[0] ?? session.location ?? appConfig.city.center
);

function fitAll() {
  mapRef.value?.fitPoints(admin.mapDrivers, 60);
}

function select(id: string) {
  selectedId.value = id;
  const d = admin.monitored.find((x) => x.id === id);
  if (d?.position) {
    mapRef.value?.flyTo(d.position, 16);
  }
}

// Encuadrar a todos la primera vez que llegan
const stopFirstFit = watch(
  () => admin.mapDrivers.length,
  (n) => {
    if (n) {
      window.setTimeout(fitAll, 100);
      stopFirstFit();
    }
  }
);

let timer: number | undefined;
onMounted(() => {
  admin.refresh();
  // Estadísticas y últimas posiciones de los desconectados
  timer = window.setInterval(() => admin.refresh(), 30_000);
});
onBeforeUnmount(() => window.clearInterval(timer));

function logout() {
  admin.reset();
  session.logout();
  router.push('/');
}
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="flex min-h-0 flex-1 flex-col lg:flex-row">
      <!-- Mapa del grupo -->
      <div class="relative h-[42%] shrink-0 lg:h-auto lg:flex-1">
        <MapView
          ref="mapRef"
          :center="center"
          :drivers="admin.mapDrivers"
          :selected-id="selectedId"
          @select-driver="(id) => router.push(`/admin/drivers/${id}`)"
          @map-click="selectedId = null"
        />
        <button
          type="button"
          class="fab absolute bottom-3 right-3 z-[500] w-auto px-4 text-sm font-semibold"
          @click="fitAll"
        >
          Ver a todos
        </button>
      </div>

      <!-- Panel -->
      <aside
        class="scroll-area min-h-0 flex-1 space-y-5 bg-surface p-4 lg:w-[400px] lg:flex-none"
      >
        <div class="card flex items-center gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <div
              class="text-xs font-semibold uppercase tracking-wide text-ink-mute"
            >
              Jefe de grupo
            </div>
            <div class="truncate font-bold">{{ session.user?.name }}</div>
          </div>
          <button
            type="button"
            class="text-xs font-semibold text-ink-mute hover:text-alert"
            @click="logout"
          >
            Salir
          </button>
        </div>

        <div v-if="admin.portal" class="card space-y-2 px-4 py-3">
          <div
            class="text-xs font-semibold uppercase tracking-wide text-ink-mute"
          >
            Link para tus clientes · {{ admin.portal.name }}
          </div>
          <a
            :href="portalUrl"
            target="_blank"
            rel="noopener"
            class="block truncate font-semibold text-primary"
            >{{ portalUrl }}</a
          >
          <div class="grid grid-cols-2 gap-2">
            <AppButton variant="ghost" size="sm" @click="copyLink">
              {{ copied ? '✓ Copiado' : 'Copiar link' }}
            </AppButton>
            <a
              :href="`https://wa.me/?text=${shareText}`"
              target="_blank"
              rel="noopener"
              class="inline-flex h-9 items-center justify-center rounded-xl bg-success px-3 text-sm font-semibold text-white"
              >💬 WhatsApp</a
            >
          </div>
        </div>

        <section v-if="toAssign.length">
          <h2 class="mb-2 text-sm font-bold uppercase tracking-wide text-alert">
            Buscando repartidor ({{ toAssign.length }})
          </h2>
          <div class="space-y-2.5">
            <AssignCard v-for="o in toAssign" :key="o.id" :order="o" />
          </div>
        </section>

        <div class="grid grid-cols-2 gap-2">
          <div v-for="s in stats" :key="s.label" class="card px-3.5 py-3">
            <div class="text-[11px] font-semibold text-ink-mute">
              {{ s.label }}
            </div>
            <div class="text-xl font-extrabold">{{ s.value }}</div>
          </div>
        </div>

        <section>
          <div class="mb-2 flex items-center justify-between">
            <h2 class="text-sm font-bold uppercase tracking-wide text-ink-mute">
              Repartidores
            </h2>
            <RouterLink
              to="/admin/drivers/new"
              class="text-sm font-semibold text-primary"
            >
              + Agregar
            </RouterLink>
          </div>
          <div class="card p-1.5">
            <GroupDriverRow
              v-for="d in sortedDrivers"
              :key="d.id"
              :driver="d"
              :selected="selectedId === d.id"
              compact
              @select="select(d.id)"
            />
            <div
              v-if="admin.loaded && !admin.drivers.length"
              class="space-y-3 p-5 text-center"
            >
              <p class="text-sm text-ink-soft">
                Aún no tienes repartidores en tu grupo.
              </p>
              <AppButton @click="router.push('/admin/drivers/new')"
                >Agregar el primero</AppButton
              >
            </div>
            <p v-if="admin.error" class="field-error p-3">{{ admin.error }}</p>
          </div>
          <p v-if="selectedId" class="mt-2 text-center text-xs text-ink-mute">
            <RouterLink
              :to="`/admin/drivers/${selectedId}`"
              class="font-semibold text-primary"
            >
              Ver detalle de
              {{
                firstName(
                  admin.drivers.find((d) => d.id === selectedId)?.name ?? ''
                )
              }}
              →
            </RouterLink>
          </p>
        </section>

        <section>
          <h2
            class="mb-2 text-sm font-bold uppercase tracking-wide text-ink-mute"
          >
            Pedidos en curso
          </h2>
          <div class="space-y-2.5">
            <OrderListItem
              v-for="o in activeOrders"
              :key="o.id"
              :order="o"
              mode="admin"
            />
            <p
              v-if="!activeOrders.length"
              class="rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-ink-mute"
            >
              Ningún pedido en curso ahora.
            </p>
          </div>
        </section>
      </aside>
    </div>
    <BottomNav />
  </div>
</template>
