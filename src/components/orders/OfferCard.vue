<script setup lang="ts">
import { computed } from 'vue';
import AppButton from '@/components/ui/AppButton.vue';
import type { LatLng, Order } from '@/types';
import { DISPATCH } from '@/utils/dispatch';
import { formatMoney, timeAgo } from '@/utils/format';
import { distanceM, formatDistance, roadDistanceM } from '@/utils/geo';

/** Pedido sin dueño que se le ofrece al repartidor: el primero que lo toma se lo queda */
const props = defineProps<{
  order: Order;
  from: LatLng | null;
  disabled?: boolean;
  loading?: boolean;
}>();
defineEmits<{ claim: []; dismiss: [] }>();

const pickup = computed(() => props.order.pickup ?? props.order.dropoff);
const toPickupM = computed(() =>
  props.from ? roadDistanceM(props.from, pickup.value) : null
);
const near = computed(
  () => !!props.from && distanceM(props.from, pickup.value) <= DISPATCH.nearM
);
const tripM = computed(() => roadDistanceM(pickup.value, props.order.dropoff));
</script>

<template>
  <div class="rounded-2xl border-2 border-primary bg-white p-4 shadow-card">
    <div class="mb-2 flex items-center justify-between gap-2">
      <span class="chip bg-primary text-white">
        {{ near ? '📍 Cerca de ti' : '🛵 Disponible' }}
      </span>
      <span class="text-xs text-ink-mute"
        >{{ order.code }} · {{ timeAgo(order.createdAt) }}</span
      >
    </div>
    <div class="space-y-1 text-sm">
      <p>
        <span class="text-ink-mute">🏪 Recoger:</span>
        {{ order.pickup?.label ?? '—' }}
        <span v-if="toPickupM !== null" class="font-semibold text-primary-dark">
          · a {{ formatDistance(toPickupM) }} de ti</span
        >
      </p>
      <p>
        <span class="text-ink-mute">🏠 Entregar a {{ order.clientName }}:</span>
        {{ order.dropoff.label }}
      </p>
      <p v-if="order.description" class="text-ink-soft">
        📝 {{ order.description }}
      </p>
    </div>
    <div class="mt-3">
      <div class="text-2xl font-extrabold">{{ formatMoney(order.fee) }}</div>
      <div class="text-xs text-ink-mute">
        {{ formatDistance(tripM) }} de recoger a entregar · efectivo
      </div>
    </div>
    <div class="mt-3 grid grid-cols-[1fr_2fr] gap-2">
      <AppButton variant="ghost" @click="$emit('dismiss')">Ahora no</AppButton>
      <AppButton
        variant="success"
        :disabled="disabled"
        :loading="loading"
        @click="$emit('claim')"
        >Tomar pedido</AppButton
      >
    </div>
    <p v-if="disabled" class="mt-2 text-center text-xs text-ink-mute">
      Termina tu pedido actual para tomar otro
    </p>
  </div>
</template>
