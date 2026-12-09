<script setup lang="ts">
import { initials } from '@/utils/format';

withDefaults(
  defineProps<{ name: string; color: string; size?: number; moto?: boolean }>(),
  {
    size: 44,
    moto: false,
  }
);
</script>

<template>
  <div
    class="relative flex shrink-0 items-center justify-center rounded-full font-bold text-white"
    :style="{
      background: color,
      width: `${size}px`,
      height: `${size}px`,
      fontSize: `${size * 0.36}px`,
    }"
  >
    {{ initials(name) }}
    <span
      v-if="moto"
      class="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] shadow"
      >🛵</span
    >
  </div>
</template>
