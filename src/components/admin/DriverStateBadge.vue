<script setup lang="ts">
import type { DriverState } from '@/store';

defineProps<{ state: DriverState }>();

const META: Record<DriverState, { label: string; tone: string; dot: string }> =
  {
    online: {
      label: 'Disponible',
      tone: 'bg-green-100 text-green-800',
      dot: 'bg-success',
    },
    busy: {
      label: 'En pedido',
      tone: 'bg-primary-soft text-primary-dark',
      dot: 'bg-primary',
    },
    offline: {
      label: 'Desconectado',
      tone: 'bg-gray-100 text-ink-soft',
      dot: 'bg-gray-400',
    },
    inactive: {
      label: 'Desactivado',
      tone: 'bg-red-50 text-alert',
      dot: 'bg-alert',
    },
  };
</script>

<template>
  <span class="chip" :class="META[state].tone">
    <span class="h-1.5 w-1.5 rounded-full" :class="META[state].dot" />
    {{ META[state].label }}
  </span>
</template>
