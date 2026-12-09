<script setup lang="ts">
import type { OrderStatus } from '@/types';
import { STATUS_META } from '@/utils/order';

defineProps<{ status: OrderStatus; unassigned?: boolean }>();
</script>

<template>
  <span
    v-if="unassigned && status === 'pending'"
    class="chip bg-red-100 text-red-700"
    >Buscando repartidor</span
  >
  <span v-else class="chip" :class="STATUS_META[status].tone">{{
    STATUS_META[status].label
  }}</span>
</template>
