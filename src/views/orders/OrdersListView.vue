<script setup lang="ts">
import { computed } from 'vue';
import BottomNav from '@/components/layout/BottomNav.vue';
import TopBar from '@/components/layout/TopBar.vue';
import OrderListItem from '@/components/orders/OrderListItem.vue';
import { useRealtimeStore, useSessionStore } from '@/store';
import { isActive } from '@/utils/order';

const session = useSessionStore();
const rt = useRealtimeStore();

const mine = computed(() => (session.user ? rt.ordersOf(session.user.id) : []));
const active = computed(() => mine.value.filter(isActive));
const past = computed(() => mine.value.filter((o) => !isActive(o)));

const unread = (orderId: string) =>
  session.user
    ? rt.unreadFor(orderId, session.user.id, session.lastRead[orderId] ?? 0)
    : 0;
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <TopBar :title="session.isDriver ? 'Mis viajes' : 'Mis pedidos'" />
    <div class="scroll-area flex-1 space-y-6 p-4">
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
            :as-driver="session.isDriver"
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
            :as-driver="session.isDriver"
          />
        </div>
        <div
          v-if="!past.length"
          class="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-ink-mute"
        >
          {{
            session.isDriver
              ? 'Aún no has hecho entregas.'
              : 'Aún no has hecho pedidos.'
          }}
        </div>
      </section>
    </div>
    <BottomNav />
  </div>
</template>
