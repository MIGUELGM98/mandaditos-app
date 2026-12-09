<script setup lang="ts">
import { computed } from 'vue';
import StatusBadge from '@/components/ui/StatusBadge.vue';
import type { Order } from '@/types';
import { formatMoney, timeAgo } from '@/utils/format';
import { CATEGORY_META } from '@/utils/order';

const props = defineProps<{
  order: Order;
  mode: 'client' | 'driver' | 'admin';
  unread?: number;
}>();
const people = computed(() => {
  const o = props.order;
  if (props.mode === 'admin') {
    return `🛵 ${o.driverName ?? 'Sin repartidor'} → ${o.clientName}`;
  }
  return props.mode === 'driver'
    ? `Cliente: ${o.clientName}`
    : `Repartidor: ${o.driverName ?? 'por asignar'}`;
});
/** Los pedidos del portal pueden no traer nota: mostrar de dónde se recoge */
const title = computed(
  () =>
    props.order.description ||
    `Recoger en ${props.order.pickup?.label ?? props.order.dropoff.label}`
);
</script>

<template>
  <RouterLink
    :to="`/orders/${order.id}`"
    class="card flex gap-3 p-3.5 active:scale-[0.99]"
  >
    <div
      class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-2xl"
    >
      {{ CATEGORY_META[order.category].icon }}
    </div>
    <div class="min-w-0 flex-1">
      <div class="flex items-center justify-between gap-2">
        <span class="truncate font-semibold">{{ title }}</span>
        <span class="shrink-0 text-sm font-bold">{{
          formatMoney(order.fee)
        }}</span>
      </div>
      <div class="truncate text-xs text-ink-soft">
        {{ people }} ·
        {{ timeAgo(order.createdAt) }}
      </div>
      <div class="mt-1.5 flex items-center gap-2">
        <StatusBadge :status="order.status" :unassigned="!order.driverId" />
        <span v-if="unread" class="chip bg-primary text-white"
          >💬 {{ unread }}</span
        >
      </div>
    </div>
  </RouterLink>
</template>
