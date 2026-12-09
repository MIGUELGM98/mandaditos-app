<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useRealtimeStore, useSessionStore } from '@/store';
import { isActive } from '@/utils/order';

const session = useSessionStore();
const rt = useRealtimeStore();
const route = useRoute();

const activeCount = computed(() =>
  session.user ? rt.ordersOf(session.user.id).filter(isActive).length : 0
);

const items = computed(() => {
  if (session.isAdmin) {
    const active = rt.orders.filter(isActive).length;
    return [
      { to: '/admin', icon: '🗺️', label: 'Mapa', badge: 0 },
      { to: '/admin/drivers', icon: '🛵', label: 'Repartidores', badge: 0 },
      { to: '/orders', icon: '🧾', label: 'Pedidos', badge: active },
      { to: '/admin/stats', icon: '📊', label: 'Estadísticas', badge: 0 },
    ];
  }
  return [
    {
      to: session.homeRoute,
      icon: session.isDriver ? '🛵' : '🗺️',
      label: 'Inicio',
      badge: 0,
    },
    {
      to: '/orders',
      icon: '🧾',
      label: session.isDriver ? 'Viajes' : 'Pedidos',
      badge: activeCount.value,
    },
  ];
});
</script>

<template>
  <nav
    class="flex shrink-0 border-t border-gray-100 bg-white pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5"
  >
    <RouterLink
      v-for="item in items"
      :key="item.to"
      :to="item.to"
      class="relative flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-semibold"
      :class="route.path === item.to ? 'text-primary' : 'text-ink-mute'"
    >
      <span class="text-xl leading-none">{{ item.icon }}</span>
      {{ item.label }}
      <span
        v-if="item.badge"
        class="absolute right-[calc(50%-22px)] top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] text-white"
        >{{ item.badge }}</span
      >
    </RouterLink>
  </nav>
</template>
