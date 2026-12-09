import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { backend } from '@/services/backend.service';
import type { ChatMessage, Driver, Order } from '@/types';

/** Lo que "llega del servidor": repartidores, pedidos y mensajes */
export const useRealtimeStore = defineStore('realtime', () => {
  const realDrivers = ref<Driver[]>([]);
  const bots = ref<Driver[]>([]);
  const orders = ref<Order[]>([]);
  const messages = ref<ChatMessage[]>([]);
  const now = ref(Date.now());
  let started = false;

  function start() {
    if (started) {
      return;
    }
    started = true;
    backend.subscribe((s) => {
      realDrivers.value = s.drivers;
      orders.value = s.orders;
      messages.value = s.messages;
    });
    window.setInterval(() => (now.value = Date.now()), 2000);
  }

  function setBots(list: Driver[]) {
    bots.value = list;
  }

  /** Repartidores reales conectados (con señal reciente) + simulados */
  const liveDrivers = computed(() => [
    ...realDrivers.value.filter((d) => d.online),
    ...bots.value,
  ]);

  const driverById = (id: string) =>
    bots.value.find((d) => d.id === id) ??
    realDrivers.value.find((d) => d.id === id);

  const orderById = (id: string) => orders.value.find((o) => o.id === id);

  const messagesFor = (orderId: string) =>
    messages.value
      .filter((m) => m.orderId === orderId)
      .sort((a, b) => a.createdAt - b.createdAt);

  const unreadFor = (orderId: string, userId: string, since: number) =>
    messages.value.filter(
      (m) =>
        m.orderId === orderId && m.senderId !== userId && m.createdAt > since
    ).length;

  const ordersOf = (userId: string) =>
    orders.value
      .filter((o) => o.clientId === userId || o.driverId === userId)
      .sort((a, b) => b.createdAt - a.createdAt);

  return {
    realDrivers,
    bots,
    orders,
    messages,
    now,
    liveDrivers,
    start,
    setBots,
    driverById,
    orderById,
    messagesFor,
    unreadFor,
    ordersOf,
  };
});
