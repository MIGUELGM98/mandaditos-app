<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DriverStateBadge from '@/components/admin/DriverStateBadge.vue';
import TopBar from '@/components/layout/TopBar.vue';
import MapView from '@/components/map/MapView.vue';
import OrderListItem from '@/components/orders/OrderListItem.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useToast } from '@/composables/useToast';
import { appConfig } from '@/config/app.config';
import { useAdminStore, useRealtimeStore } from '@/store';
import {
  colorFor,
  formatMoney,
  formatPhone,
  friendlyPassword,
  timeAgo,
} from '@/utils/format';

const route = useRoute();
const router = useRouter();
const admin = useAdminStore();
const rt = useRealtimeStore();
const { toast } = useToast();

const mapRef = ref<InstanceType<typeof MapView> | null>(null);
const id = computed(() => String(route.params.id));
const driver = computed(
  () => admin.monitored.find((d) => d.id === id.value) ?? null
);
const mapDriver = computed(() =>
  admin.mapDrivers.filter((d) => d.id === id.value)
);
const orders = computed(() =>
  rt.orders
    .filter((o) => o.driverId === id.value)
    .sort((a, b) => b.createdAt - a.createdAt)
);

const editing = ref(false);
const form = ref({ name: '', vehicle: '' });
const newPassword = ref<string | null>(null);
const busy = ref(false);

function startEdit() {
  if (driver.value) {
    form.value = { name: driver.value.name, vehicle: driver.value.vehicle };
    editing.value = true;
  }
}

async function run(fn: () => Promise<unknown>, ok: string) {
  busy.value = true;
  try {
    await fn();
    toast({ icon: '✅', title: ok });
    return true;
  } catch (e) {
    toast({ icon: '⚠️', title: (e as Error).message });
    return false;
  } finally {
    busy.value = false;
  }
}

async function saveEdit() {
  const done = await run(
    () =>
      admin.updateDriver(id.value, {
        name: form.value.name.trim(),
        vehicle: form.value.vehicle.trim(),
      }),
    'Datos actualizados'
  );
  if (done) {
    editing.value = false;
  }
}

async function resetPassword() {
  if (
    !window.confirm(
      'Se generará una contraseña nueva y se cerrará su sesión. ¿Continuar?'
    )
  ) {
    return;
  }
  const pw = friendlyPassword();
  if (
    await run(
      () => admin.updateDriver(id.value, { password: pw }),
      'Contraseña cambiada'
    )
  ) {
    newPassword.value = pw;
  }
}

async function toggleActive() {
  const d = driver.value;
  if (!d) {
    return;
  }
  if (
    d.active &&
    !window.confirm(
      `¿Desactivar a ${d.name}? Ya no podrá entrar ni recibir pedidos.`
    )
  ) {
    return;
  }
  await run(
    () => admin.updateDriver(id.value, { active: !d.active }),
    d.active ? 'Repartidor desactivado' : 'Repartidor activado'
  );
}

watch(
  () => driver.value?.position,
  (p) => p && mapRef.value?.flyTo(p, 15)
);

onMounted(() => {
  if (!admin.loaded) {
    admin.refresh();
  }
});
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <TopBar
      :title="driver?.name ?? 'Repartidor'"
      :subtitle="driver?.vehicle"
      back="/admin/drivers"
    />

    <div
      v-if="!driver"
      class="flex flex-1 items-center justify-center p-6 text-center text-ink-soft"
    >
      {{ admin.loaded ? 'Ese repartidor no es de tu grupo.' : 'Cargando…' }}
    </div>

    <div v-else class="scroll-area flex-1 space-y-4 p-4">
      <div class="relative h-52 overflow-hidden rounded-card shadow-card">
        <MapView
          ref="mapRef"
          :center="driver.position ?? appConfig.city.center"
          :drivers="mapDriver"
          :selected-id="driver.id"
        />
        <div
          v-if="!driver.position"
          class="absolute inset-0 z-[500] flex items-center justify-center bg-white/70 text-sm text-ink-soft"
        >
          Aún no ha compartido su ubicación
        </div>
      </div>

      <section class="card space-y-3 p-4">
        <div class="flex items-center gap-3">
          <AppAvatar :name="driver.name" :color="colorFor(driver.id)" moto />
          <div class="min-w-0 flex-1">
            <div class="font-bold">{{ driver.name }}</div>
            <a
              :href="`tel:${driver.phone}`"
              class="text-sm font-semibold text-primary"
            >
              📞 {{ formatPhone(driver.phone) }}
            </a>
          </div>
          <DriverStateBadge :state="driver.state" />
        </div>
        <p v-if="driver.position" class="text-xs text-ink-mute">
          {{
            driver.state === 'offline'
              ? 'Última ubicación'
              : 'Ubicación en vivo'
          }}
          ·
          {{ timeAgo(driver.position.at) }}
        </p>
        <RouterLink
          v-if="driver.activeOrderId"
          :to="`/orders/${driver.activeOrderId}`"
          class="block rounded-xl bg-ink px-3.5 py-2.5 text-sm font-semibold text-white"
        >
          🛵 Tiene un pedido en curso · ver →
        </RouterLink>
        <div
          class="grid grid-cols-3 gap-2 rounded-xl bg-surface p-3 text-center"
        >
          <div>
            <div class="text-[11px] text-ink-mute">Entregas</div>
            <div class="font-bold">{{ driver.trips }}</div>
          </div>
          <div>
            <div class="text-[11px] text-ink-mute">Calificación</div>
            <div class="font-bold">★ {{ driver.rating.toFixed(1) }}</div>
          </div>
          <div>
            <div class="text-[11px] text-ink-mute">Envíos</div>
            <div class="font-bold">{{ formatMoney(driver.earnings) }}</div>
          </div>
        </div>
      </section>

      <section class="card space-y-3 p-4">
        <h2 class="text-sm font-bold uppercase tracking-wide text-ink-mute">
          Cuenta
        </h2>
        <div v-if="editing" class="space-y-3">
          <div>
            <label class="label" for="edit-name">Nombre</label>
            <input id="edit-name" v-model="form.name" class="input" />
          </div>
          <div>
            <label class="label" for="edit-vehicle">Moto</label>
            <input id="edit-vehicle" v-model="form.vehicle" class="input" />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <AppButton variant="ghost" @click="editing = false"
              >Cancelar</AppButton
            >
            <AppButton :loading="busy" @click="saveEdit">Guardar</AppButton>
          </div>
        </div>
        <div v-else class="grid grid-cols-2 gap-2">
          <AppButton variant="ghost" @click="startEdit">Editar datos</AppButton>
          <AppButton variant="ghost" :loading="busy" @click="resetPassword"
            >Nueva contraseña</AppButton
          >
        </div>
        <div v-if="newPassword" class="rounded-xl bg-primary-soft p-3 text-sm">
          Nueva contraseña: <b class="font-mono">{{ newPassword }}</b>
          <p class="mt-1 text-xs text-ink-soft">
            Mándasela; no se vuelve a mostrar.
          </p>
        </div>
        <AppButton
          :variant="driver.active ? 'danger' : 'success'"
          block
          :loading="busy"
          @click="toggleActive"
        >
          {{ driver.active ? 'Desactivar repartidor' : 'Activar repartidor' }}
        </AppButton>
      </section>

      <section>
        <h2
          class="mb-2 text-sm font-bold uppercase tracking-wide text-ink-mute"
        >
          Sus pedidos ({{ orders.length }})
        </h2>
        <div class="space-y-2.5">
          <OrderListItem
            v-for="o in orders"
            :key="o.id"
            :order="o"
            mode="admin"
          />
          <p
            v-if="!orders.length"
            class="rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-ink-mute"
          >
            Todavía no tiene pedidos.
          </p>
        </div>
      </section>
      <AppButton variant="ghost" block @click="router.push('/admin')"
        >Volver al mapa</AppButton
      >
    </div>
  </div>
</template>
