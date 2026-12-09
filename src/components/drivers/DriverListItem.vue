<script setup lang="ts">
import AppAvatar from '@/components/ui/AppAvatar.vue';
import type { Driver } from '@/types';
import { formatDistance, formatEta } from '@/utils/geo';

defineProps<{ driver: Driver; distance: number; selected?: boolean }>();
defineEmits<{ select: [] }>();
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition"
    :class="
      selected
        ? 'border-primary bg-primary-soft'
        : 'border-transparent hover:bg-gray-50'
    "
    @click="$emit('select')"
  >
    <AppAvatar :name="driver.name" :color="driver.avatarColor" moto />
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-1.5">
        <span class="truncate font-semibold">{{ driver.name }}</span>
        <span
          v-if="!driver.isBot"
          class="chip bg-green-100 px-1.5 py-0 text-[10px] text-green-800"
          >EN VIVO</span
        >
      </div>
      <div class="truncate text-xs text-ink-soft">
        ★ {{ driver.rating.toFixed(1) }} · {{ driver.trips }} viajes ·
        {{ driver.vehicle }}
      </div>
    </div>
    <div class="text-right">
      <div v-if="driver.busy" class="chip bg-gray-100 text-ink-soft">
        Ocupado
      </div>
      <template v-else>
        <div class="text-sm font-bold">{{ formatEta(distance) }}</div>
        <div class="text-xs text-ink-mute">{{ formatDistance(distance) }}</div>
      </template>
    </div>
  </button>
</template>
