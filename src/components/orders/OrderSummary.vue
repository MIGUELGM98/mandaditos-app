<script setup lang="ts">
import type { Order } from '@/types';
import { formatMoney } from '@/utils/format';
import { CATEGORY_META } from '@/utils/order';

defineProps<{ order: Order }>();
</script>

<template>
  <div class="space-y-3 text-sm">
    <div class="flex gap-3">
      <span class="text-xl">{{ CATEGORY_META[order.category].icon }}</span>
      <div>
        <div
          class="text-xs font-semibold uppercase tracking-wide text-ink-mute"
        >
          {{ CATEGORY_META[order.category].label }} · {{ order.code }}
        </div>
        <p class="whitespace-pre-line text-ink">{{ order.description }}</p>
      </div>
    </div>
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
          Entregar en
        </div>
        <p>{{ order.dropoff.label }}</p>
      </div>
    </div>
    <div class="grid grid-cols-3 gap-2 rounded-xl bg-surface p-3 text-center">
      <div>
        <div class="text-[11px] text-ink-mute">Presupuesto</div>
        <div class="font-bold">
          {{ order.budget ? formatMoney(order.budget) : '—' }}
        </div>
      </div>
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
