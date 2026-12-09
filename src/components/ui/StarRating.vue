<script setup lang="ts">
import { ref } from 'vue';

const props = withDefaults(
  defineProps<{ modelValue: number | null; readonly?: boolean }>(),
  {
    readonly: false,
  }
);
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();
const hover = ref(0);

const filled = (n: number) => (hover.value || props.modelValue || 0) >= n;
</script>

<template>
  <div class="flex gap-1" @mouseleave="hover = 0">
    <button
      v-for="n in 5"
      :key="n"
      type="button"
      class="text-3xl leading-none transition"
      :class="[
        filled(n) ? 'text-amber-400' : 'text-gray-200',
        readonly ? 'cursor-default' : 'hover:scale-110',
      ]"
      :disabled="readonly"
      :aria-label="`${n} estrellas`"
      @mouseenter="!readonly && (hover = n)"
      @click="emit('update:modelValue', n)"
    >
      ★
    </button>
  </div>
</template>
