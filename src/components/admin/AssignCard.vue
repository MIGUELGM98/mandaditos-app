<script setup lang="ts">
import { computed, ref } from 'vue';
import AppButton from '@/components/ui/AppButton.vue';
import { backend } from '@/services/backend.service';
import { useAdminStore, useRealtimeStore } from '@/store';
import type { Order } from '@/types';
import { formatMoney, formatPhone, timeAgo } from '@/utils/format';
import { secondsToAll } from '@/utils/dispatch';
import { wasJustRejected } from '@/utils/order';

const props = defineProps<{ order: Order }>();
const admin = useAdminStore();
const rt = useRealtimeStore();

/** En qué va el reparto automático */
const stage = computed(() => {
  const left = secondsToAll(props.order.createdAt, rt.now);
  const free = admin.monitored.filter((d) => d.state === 'online').length;
  if (!free) {
    return 'Ningún repartidor libre conectado ahora';
  }
  return left > 0
    ? `Ofreciéndolo a los cercanos · a todos en ${left} s`
    : `Ofrecido a tus ${free} repartidores libres`;
});

const driverId = ref('');
const busy = ref(false);

/** Primero los conectados y libres; los ocupados no se pueden elegir */
const options = computed(() => {
  const rank = { online: 0, offline: 1, busy: 2, inactive: 3 } as const;
  return admin.monitored
    .filter((d) => d.active)
    .sort((a, b) => rank[a.state] - rank[b.state]);
});

async function assign() {
  if (!driverId.value) {
    return;
  }
  busy.value = true;
  const ok = await backend.assignOrder(props.order.id, driverId.value);
  busy.value = false;
  if (ok) {
    driverId.value = '';
  }
}
</script>

<template>
  <div class="card space-y-2.5 border-2 border-red-200 p-3.5">
    <RouterLink :to="`/orders/${order.id}`" class="block">
      <div class="flex items-center justify-between gap-2">
        <span class="font-bold">{{ order.clientName }}</span>
        <span class="text-sm font-bold">{{ formatMoney(order.fee) }}</span>
      </div>
      <div class="text-xs text-ink-soft">
        {{ order.code }} · {{ timeAgo(order.createdAt) }}
        <template v-if="order.customerPhone">
          · {{ formatPhone(order.customerPhone) }}</template
        >
      </div>
      <div class="mt-1.5 space-y-0.5 text-sm">
        <p class="truncate">🏪 {{ order.pickup?.label }}</p>
        <p class="truncate">🏠 {{ order.dropoff.label }}</p>
        <p v-if="order.description" class="truncate text-ink-soft">
          📝 {{ order.description }}
        </p>
      </div>
      <p class="mt-1 text-xs font-semibold text-amber-700">📡 {{ stage }}</p>
      <p
        v-if="wasJustRejected(order)"
        class="mt-1 text-xs font-semibold text-alert"
      >
        ↩️ Un repartidor lo rechazó
      </p>
    </RouterLink>
    <div class="flex gap-2">
      <select
        v-model="driverId"
        class="input py-2"
        :aria-label="`Repartidor para ${order.code}`"
      >
        <option value="" disabled>O asígnalo tú…</option>
        <option
          v-for="d in options"
          :key="d.id"
          :value="d.id"
          :disabled="d.state === 'busy'"
        >
          {{ d.name }} ·
          {{
            d.state === 'online'
              ? 'disponible'
              : d.state === 'busy'
                ? 'ocupado'
                : 'desconectado'
          }}
        </option>
      </select>
      <AppButton :disabled="!driverId" :loading="busy" @click="assign"
        >Asignar</AppButton
      >
    </div>
  </div>
</template>
