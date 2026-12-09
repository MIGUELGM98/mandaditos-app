<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui';

const model = defineModel<boolean>({ required: true });
</script>

<template>
  <SwitchRoot
    v-model="model"
    class="relative flex h-7 w-12 shrink-0 cursor-pointer rounded-full bg-gray-300 transition-colors data-[state=checked]:bg-success"
  >
    <SwitchThumb
      class="my-auto block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform will-change-transform data-[state=checked]:translate-x-6"
    />
  </SwitchRoot>
</template>
