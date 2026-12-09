<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useToast, type Toast } from '@/composables/useToast';

const { toasts, dismiss } = useToast();
const router = useRouter();

function open(t: Toast) {
  dismiss(t.id);
  if (t.to) {
    router.push(t.to);
  }
}
</script>

<template>
  <div
    class="pointer-events-none absolute inset-x-0 top-3 z-[2000] flex flex-col items-center gap-2 px-3"
  >
    <TransitionGroup
      enter-from-class="-translate-y-4 opacity-0"
      leave-to-class="-translate-y-4 opacity-0"
      enter-active-class="transition duration-300"
      leave-active-class="transition duration-200"
    >
      <button
        v-for="t in toasts"
        :key="t.id"
        type="button"
        class="pointer-events-auto flex w-full items-start gap-3 rounded-2xl bg-ink/95 px-4 py-3 text-left text-white shadow-xl backdrop-blur"
        @click="open(t)"
      >
        <span v-if="t.icon" class="text-xl leading-6">{{ t.icon }}</span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-semibold">{{ t.title }}</span>
          <span v-if="t.body" class="block truncate text-xs text-white/70">{{
            t.body
          }}</span>
        </span>
      </button>
    </TransitionGroup>
  </div>
</template>
