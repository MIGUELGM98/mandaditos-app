<script setup lang="ts">
import { computed, ref } from 'vue';
import BottomNav from '@/components/layout/BottomNav.vue';
import TopBar from '@/components/layout/TopBar.vue';
import OrderListItem from '@/components/orders/OrderListItem.vue';
import { useRealtimeStore, useSessionStore } from '@/store';
import type { OrderStatus } from '@/types';
import { isActive, STATUS_META } from '@/utils/order';

const session = useSessionStore();
const rt = useRealtimeStore();

const mode = computed(() => session.user?.role ?? 'client');

/** El servidor solo manda lo que le toca a cada quien (al admin, los de su grupo) */
const mine = computed(() =>
  !session.user
    ? []
    : mode.value === 'admin'
      ? [...rt.orders].sort((a, b) => b.createdAt - a.createdAt)
      : rt.ordersOf(session.user.id)
);

const statusFilter = ref<OrderStatus | 'all'>('all');
const filtered = computed(() =>
  statusFilter.value === 'all'
    ? mine.value
    : mine.value.filter((o) => o.status === statusFilter.value)
);
const active = computed(() => filtered.value.filter(isActive));
const past = computed(() => filtered.value.filter((o) => !isActive(o)));

const title = computed(
  () =>
    ({
      client: 'Mis pedidos',
      driver: 'Mis viajes',
      admin: 'Pedidos del grupo',
    })[mode.value]
);

const unread = (orderId: string) =>
  session.user && mode.value !== 'admin'
    ? rt.unreadFor(orderId, session.user.id, session.lastRead[orderId] ?? 0)
    : 0;
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <TopBar :title="title" />
    <div class="scroll-area flex-1 space-y-6 p-4">
      <div
        v-if="mode === 'admin'"
        class="scroll-area -mx-4 flex gap-2 overflow-x-auto px-4"
      >
        <button
          v-for="s in [
            'all',
            'pending',
            'accepted',
            'delivering',
            'delivered',
            'rejected',
            'cancelled',
          ] as const"
          :key="s"
          type="button"
          class="chip shrink-0 border py-1.5"
          :class="
            statusFilter === s
              ? 'border-primary bg-primary-soft text-primary-dark'
              : 'border-gray-200 bg-white text-ink-soft'
          "
          @click="statusFilter = s"
        >
          {{ s === 'all' ? 'Todos' : STATUS_META[s].label }}
        </button>
      </div>

      <section v-if="active.length">
        <h2
          class="mb-2 text-sm font-bold uppercase tracking-wide text-ink-mute"
        >
          En curso
        </h2>
        <div class="space-y-2.5">
          <OrderListItem
            v-for="o in active"
            :key="o.id"
            :order="o"
            :mode="mode"
            :unread="unread(o.id)"
          />
        </div>
      </section>
      <section>
        <h2
          class="mb-2 text-sm font-bold uppercase tracking-wide text-ink-mute"
        >
          Historial
        </h2>
        <div class="space-y-2.5">
          <OrderListItem
            v-for="o in past"
            :key="o.id"
            :order="o"
            :mode="mode"
          />
        </div>
        <div
          v-if="!past.length"
          class="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-ink-mute"
        >
          {{
            mode === 'driver'
              ? 'Aún no has hecho entregas.'
              : mode === 'admin'
                ? 'No hay pedidos aquí.'
                : 'Aún no has hecho pedidos.'
          }}
        </div>
      </section>
    </div>
    <BottomNav />
  </div>
</template>
