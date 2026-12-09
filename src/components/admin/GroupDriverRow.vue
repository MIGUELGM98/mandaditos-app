<script setup lang="ts">
import AppAvatar from '@/components/ui/AppAvatar.vue';
import type { MonitoredDriver } from '@/store';
import { colorFor, formatMoney, timeAgo } from '@/utils/format';
import DriverStateBadge from './DriverStateBadge.vue';

defineProps<{
  driver: MonitoredDriver;
  selected?: boolean;
  compact?: boolean;
}>();
defineEmits<{ select: [] }>();
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition"
    :class="[
      selected
        ? 'border-primary bg-primary-soft'
        : 'border-transparent hover:bg-gray-50',
      driver.state === 'inactive' && 'opacity-60',
    ]"
    @click="$emit('select')"
  >
    <AppAvatar
      :name="driver.name"
      :color="colorFor(driver.id)"
      :size="40"
      moto
    />
    <div class="min-w-0 flex-1">
      <div class="truncate font-semibold">{{ driver.name }}</div>
      <div class="truncate text-xs text-ink-soft">
        <template v-if="compact">
          {{
            driver.state === 'offline' && driver.position
              ? `Visto ${timeAgo(driver.position.at)}`
              : driver.vehicle
          }}
        </template>
        <template v-else>
          {{ driver.vehicle }} · {{ driver.trips }} entregas · ★
          {{ driver.rating.toFixed(1) }} ·
          {{ formatMoney(driver.earnings) }}
        </template>
      </div>
    </div>
    <DriverStateBadge :state="driver.state" />
  </button>
</template>
