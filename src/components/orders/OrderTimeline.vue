<script setup lang="ts">
import { computed } from 'vue';
import type { Order } from '@/types';
import { formatTime } from '@/utils/format';
import { TIMELINE, timelineLabel } from '@/utils/order';

const props = defineProps<{ order: Order; asDriver: boolean }>();

const steps = computed(() => {
  const reached = new Map(props.order.history.map((h) => [h.status, h.at]));
  const currentIndex = TIMELINE.indexOf(props.order.status);
  return TIMELINE.map((status, i) => ({
    status,
    label: timelineLabel(status, props.order, props.asDriver),
    at: reached.get(status),
    done: reached.has(status),
    current: i === currentIndex && status !== 'delivered',
  }));
});
</script>

<template>
  <ol class="space-y-0">
    <li
      v-for="(s, i) in steps"
      :key="s.status"
      class="relative flex gap-3 pb-4 last:pb-0"
    >
      <span
        v-if="i < steps.length - 1"
        class="absolute left-[9px] top-5 h-[calc(100%-12px)] w-0.5"
        :class="steps[i + 1].done ? 'bg-primary' : 'bg-gray-200'"
      />
      <span
        class="relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[10px] text-white"
        :class="
          s.done ? 'border-primary bg-primary' : 'border-gray-300 bg-white'
        "
      >
        <span
          v-if="s.current"
          class="absolute inset-0 animate-ping rounded-full bg-primary/40"
        />
        <template v-if="s.done">✓</template>
      </span>
      <div
        class="flex-1 text-sm"
        :class="s.done ? 'font-semibold text-ink' : 'text-ink-mute'"
      >
        {{ s.label }}
      </div>
      <div v-if="s.at" class="text-xs text-ink-mute">
        {{ formatTime(s.at) }}
      </div>
    </li>
  </ol>
</template>
