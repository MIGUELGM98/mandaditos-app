<script setup lang="ts">
import { computed } from 'vue';
import AppButton from '@/components/ui/AppButton.vue';
import type { LatLng, Order } from '@/types';
import { formatMoney, timeAgo } from '@/utils/format';
import { formatDistance, roadDistanceM } from '@/utils/geo';

const props = defineProps<{
  order: Order;
  from: LatLng | null;
  disabled?: boolean;
}>();
defineEmits<{ accept: []; reject: [] }>();

/** De donde estoy a recoger, y de ahí a entregar */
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
      <span class="chip bg-primary text-white"
        >🛵 Pedido nuevo · {{ order.code }}</span
      >
      <span class="text-xs text-ink-mute">{{ timeAgo(order.createdAt) }}</span>
    </div>
    <div class="space-y-1 text-sm">
      <p>
        <span class="text-ink-mute">🏪 Recoger:</span>
        {{ order.pickup?.label ?? '—' }}
      </p>
      <p>
        <span class="text-ink-mute">🏠 Entregar a {{ order.clientName }}:</span>
        {{ order.dropoff.label }}
      </p>
      <p v-if="order.description" class="text-ink-soft">
        📝 {{ order.description }}
      </p>
    </div>
    <div class="mt-3 flex items-end justify-between">
      <div>
        <div class="text-2xl font-extrabold">{{ formatMoney(order.fee) }}</div>
        <div class="text-xs text-ink-mute">
          <template v-if="tripM"
            >{{ formatDistance(tripM) }} de recorrido ·
          </template>
          {{ order.payment === 'cash' ? 'Efectivo' : 'Transferencia' }}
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
