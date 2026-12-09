<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'dark';
    size?: 'md' | 'lg' | 'sm';
    block?: boolean;
    loading?: boolean;
    disabled?: boolean;
    type?: 'button' | 'submit';
  }>(),
  {
    variant: 'primary',
    size: 'md',
    block: false,
    loading: false,
    disabled: false,
    type: 'button',
  }
);

const classes = computed(() => [
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
  {
    primary: 'bg-primary text-white hover:bg-primary-dark',
    secondary: 'bg-primary-soft text-primary-dark hover:bg-orange-100',
    ghost: 'bg-white text-ink border border-gray-200 hover:bg-gray-50',
    danger: 'bg-white text-alert border border-red-200 hover:bg-red-50',
    success: 'bg-success text-white hover:bg-green-700',
    dark: 'bg-ink text-white hover:bg-slate-700',
  }[props.variant],
  {
    sm: 'h-9 px-3 text-sm',
    md: 'h-11 px-4 text-[15px]',
    lg: 'h-[52px] px-5 text-base',
  }[props.size],
  props.block && 'w-full',
]);
</script>

<template>
  <button :type="type" :class="classes" :disabled="disabled || loading">
    <span
      v-if="loading"
      class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
    <slot />
  </button>
</template>
