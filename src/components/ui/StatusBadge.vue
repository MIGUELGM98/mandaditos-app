<script setup lang="ts">
import type { OrderStatus } from '@/types';
import { STATUS_META } from '@/utils/order';

defineProps<{ status: OrderStatus }>();
</script>

<template>
  <span class="chip" :class="STATUS_META[status].tone">{{
    STATUS_META[status].label
  }}</span>
</template>
