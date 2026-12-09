<script setup lang="ts">
import { computed } from 'vue';
import AppButton from '@/components/ui/AppButton.vue';
import type { LatLng, Order } from '@/types';
import { formatMoney, timeAgo } from '@/utils/format';
import { formatDistance, roadDistanceM } from '@/utils/geo';
import { CATEGORY_META } from '@/utils/order';

const props = defineProps<{
  order: Order;
  from: LatLng | null;
  disabled?: boolean;
}>();
defineEmits<{ accept: []; reject: [] }>();

const tripM = computed(() => {
  if (!props.from) {
    return null;
  }
  const first = props.order.pickup ?? props.from;
  return (
    roadDistanceM(props.from, first) + roadDistanceM(first, props.order.dropoff)
  );
});
</script>

<template>
  <div class="rounded-2xl border-2 border-primary bg-white p-4 shadow-card">
    <div class="mb-2 flex items-center justify-between">
      <span class="chip bg-primary text-white">
        {{ CATEGORY_META[order.category].icon }} Nueva solicitud
      </span>
      <span class="text-xs text-ink-mute">{{ timeAgo(order.createdAt) }}</span>
    </div>
    <p class="font-semibold">{{ order.description }}</p>
    <p class="mt-1 text-xs text-ink-soft">
      Para {{ order.clientName }} · 🏠 {{ order.dropoff.label }}
    </p>
    <p v-if="order.pickup" class="text-xs text-ink-soft">
      🏪 {{ order.pickup.label }}
    </p>
    <div class="mt-3 flex items-end justify-between">
      <div>
        <div class="text-2xl font-extrabold">{{ formatMoney(order.fee) }}</div>
        <div class="text-xs text-ink-mute">
          <template v-if="tripM"
            >{{ formatDistance(tripM) }} de recorrido ·
          </template>
          {{ order.payment === 'cash' ? 'Efectivo' : 'Transferencia' }}
          <template v-if="order.budget">
            · compra hasta {{ formatMoney(order.budget) }}</template
          >
        </div>
      </div>
    </div>
    <div class="mt-3 grid grid-cols-2 gap-2">
      <AppButton variant="danger" @click="$emit('reject')">Rechazar</AppButton>
      <AppButton variant="success" :disabled="disabled" @click="$emit('accept')"
        >Aceptar</AppButton
      >
    </div>
    <p v-if="disabled" class="mt-2 text-center text-xs text-ink-mute">
      Termina tu pedido actual para aceptar otro
    </p>
  </div>
</template>
