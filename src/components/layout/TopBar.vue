<script setup lang="ts">
import { useRouter } from 'vue-router';

const props = defineProps<{
  title: string;
  subtitle?: string;
  back?: string | boolean;
}>();
const router = useRouter();

function goBack() {
  if (typeof props.back === 'string') {
    router.push(props.back);
  } else if (window.history.length > 1) {
    router.back();
  } else {
    router.push('/');
  }
}
</script>

<template>
  <header
    class="flex shrink-0 items-center gap-2 border-b border-gray-100 bg-white px-3 py-3"
  >
    <button
      v-if="back"
      type="button"
      class="flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-gray-100"
      aria-label="Regresar"
      @click="goBack"
    >
      ←
    </button>
    <div class="min-w-0 flex-1" :class="!back && 'pl-2'">
      <h1 class="truncate text-[17px] font-bold">{{ title }}</h1>
      <p v-if="subtitle" class="truncate text-xs text-ink-soft">
        {{ subtitle }}
      </p>
    </div>
    <slot name="right" />
  </header>
</template>
