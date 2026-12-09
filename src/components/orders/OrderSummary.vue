<script setup lang="ts">
import type { Order } from '@/types';
import { formatMoney } from '@/utils/format';

defineProps<{ order: Order }>();
</script>

<template>
  <div class="space-y-3 text-sm">
    <div class="flex gap-3">
      <span class="text-xl">🏪</span>
      <div>
        <div
          class="text-xs font-semibold uppercase tracking-wide text-ink-mute"
        >
          Recoger en
        </div>
        <p>{{ order.pickup?.label ?? 'Donde lo consiga el repartidor' }}</p>
      </div>
    </div>
    <div class="flex gap-3">
      <span class="text-xl">🏠</span>
      <div>
        <div
          class="text-xs font-semibold uppercase tracking-wide text-ink-mute"
        >
          Entregar a {{ order.clientName }}
        </div>
        <p>{{ order.dropoff.label }}</p>
      </div>
    </div>
    <div v-if="order.description" class="flex gap-3">
      <span class="text-xl">📝</span>
      <div>
        <div
          class="text-xs font-semibold uppercase tracking-wide text-ink-mute"
        >
          Nota · {{ order.code }}
        </div>
        <p class="whitespace-pre-line text-ink">{{ order.description }}</p>
      </div>
    </div>
    <div class="grid grid-cols-2 gap-2 rounded-xl bg-surface p-3 text-center">
      <div>
        <div class="text-[11px] text-ink-mute">Envío</div>
        <div class="font-bold">{{ formatMoney(order.fee) }}</div>
      </div>
      <div>
        <div class="text-[11px] text-ink-mute">Pago</div>
        <div class="font-bold">
          {{ order.payment === 'cash' ? '💵 Efectivo' : '🏦 Transf.' }}
        </div>
      </div>
    </div>
  </div>
</template>
