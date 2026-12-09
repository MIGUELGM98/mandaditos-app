import { watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { backend } from '@/services/backend.service';
import { BotEngine } from '@/simulation/bot-engine';
import {
  useAdminStore,
  useDriverStore,
  useRealtimeStore,
  useSessionStore,
} from '@/store';
import type { OrderStatus } from '@/types';
import { firstName } from '@/utils/format';
import { clientHeadline, CATEGORY_META } from '@/utils/order';
import { useToast } from './useToast';

/**
 * Arranca lo que corre "en segundo plano" según el rol de la pestaña y
 * muestra avisos de pedidos y mensajes nuevos.
 */
export function useAppRuntime() {
  const session = useSessionStore();
  const rt = useRealtimeStore();
  const driver = useDriverStore();
  const adminStore = useAdminStore();
  const route = useRoute();
  const router = useRouter();
  const { toast } = useToast();

  rt.start();
  backend.onError((message) => toast({ icon: '⚠️', title: message }));
  backend.onUnauthorized = () => {
    session.logout();
    router.push('/');
    toast({ icon: '🔒', title: 'Tu sesión expiró, vuelve a entrar' });
  };

  let engine: BotEngine | null = null;

  watch(
    () => session.user?.id,
    async () => {
      engine?.stop();
      engine = null;
      driver.stop();
      adminStore.reset();
      const u = session.user;
      if (!u || !session.token) {
        backend.disconnect();
        rt.setBots([]);
        return;
      }
      backend.connect(session.token);
      if (u.role === 'client') {
        const center = await session.locate();
        engine = new BotEngine(u.id, rt.setBots);
        engine.start(center);
      } else if (u.role === 'driver') {
        await driver.start();
      }
      // El administrador solo observa: ni bots ni ubicación propia
    },
    { immediate: true }
  );

  // Avisos de cambios de estado
  const known = new Map<string, OrderStatus>();
  let primed = false;
  const startedAt = Date.now();
  watch(
    () => rt.orders.map((o) => `${o.id}:${o.status}`).join('|'),
    () => {
      const me = session.user;
      if (!me) {
        return;
      }
      for (const o of rt.orders) {
        if (me.role === 'admin') {
          const prevAdmin = known.get(o.id);
          known.set(o.id, o.status);
          if (prevAdmin === o.status) {
            continue;
          }
          if (!prevAdmin && o.status === 'pending' && o.createdAt > startedAt) {
            toast({
              icon: CATEGORY_META[o.category].icon,
              title: `Nuevo pedido para ${firstName(o.driverName)}`,
              body: o.description,
              to: `/orders/${o.id}`,
            });
          } else if (
            prevAdmin &&
            (o.status === 'rejected' || o.status === 'cancelled')
          ) {
            toast({
              icon: '⚠️',
              title: `${o.code}: ${o.status === 'rejected' ? `${firstName(o.driverName)} lo rechazó` : 'cancelado'}`,
              body:
                o.status === 'rejected'
                  ? 'Puedes reasignarlo a otro repartidor'
                  : undefined,
              to: `/orders/${o.id}`,
            });
          }
          continue;
        }
        if (o.clientId !== me.id && o.driverId !== me.id) {
          continue;
        }
        const prev = known.get(o.id);
        known.set(o.id, o.status);
        if (!primed || prev === o.status) {
          continue;
        }
        const viewing = route.path.startsWith(`/orders/${o.id}`);
        if (
          me.role === 'driver' &&
          o.driverId === me.id &&
          o.status === 'pending' &&
          !prev
        ) {
          navigator.vibrate?.([200, 100, 200]);
          toast({
            icon: CATEGORY_META[o.category].icon,
            title: `Nueva solicitud de ${firstName(o.clientName)}`,
            body: o.description,
            to: `/orders/${o.id}`,
          });
        } else if (me.role === 'driver' && o.status === 'cancelled' && prev) {
          toast({
            icon: '⚠️',
            title: `${firstName(o.clientName)} canceló el pedido ${o.code}`,
          });
        } else if (
          me.role === 'client' &&
          o.clientId === me.id &&
          prev &&
          !viewing
        ) {
          toast({
            icon: '🛵',
            title: clientHeadline(o),
            body: o.code,
            to: `/orders/${o.id}`,
          });
        }
      }
      primed = true;
    },
    { immediate: true }
  );

  // Avisos de mensajes nuevos cuando no estás en ese chat
  let lastMsgCount = rt.messages.length;
  watch(
    () => rt.messages.length,
    (count) => {
      const me = session.user;
      const fresh = rt.messages.slice(lastMsgCount);
      lastMsgCount = count;
      if (!me) {
        return;
      }
      for (const m of fresh) {
        const o = rt.orderById(m.orderId);
        if (
          !o ||
          m.senderId === me.id ||
          (o.clientId !== me.id && o.driverId !== me.id)
        ) {
          continue;
        }
        if (route.path === `/orders/${o.id}/chat`) {
          continue;
        }
        toast({
          icon: '💬',
          title: firstName(m.senderName),
          body: m.text,
          to: `/orders/${o.id}/chat`,
        });
      }
    }
  );
}
