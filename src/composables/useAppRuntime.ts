import { watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { backend } from '@/services/backend.service';
import {
  useAdminStore,
  useDriverStore,
  useRealtimeStore,
  useSessionStore,
} from '@/store';
import type { Order } from '@/types';
import { firstName } from '@/utils/format';
import { wasJustRejected } from '@/utils/order';
import { useToast } from './useToast';

/** Vibrar (el navegador solo deja después de que la persona tocó la pantalla) */
function buzz() {
  if (navigator.userActivation?.hasBeenActive) {
    navigator.vibrate?.([200, 100, 200]);
  }
}

/** Estado + repartidor: así un pedido que vuelve a ti cuenta como nuevo */
const stateKey = (o: Order) => `${o.status}:${o.driverId ?? ''}`;

/**
 * Arranca lo que corre "en segundo plano" según el rol de la pestaña y
 * muestra avisos de pedidos y mensajes nuevos. (El portal de clientes no
 * usa nada de esto: no tiene sesión.)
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

  watch(
    () => session.user?.id,
    async () => {
      driver.stop();
      adminStore.reset();
      const u = session.user;
      if (!u || !session.token) {
        backend.disconnect();
        return;
      }
      backend.connect(session.token);
      if (u.role === 'driver') {
        await driver.start();
      }
      // El administrador solo observa: no publica ubicación propia
    },
    { immediate: true }
  );

  // Avisos de cambios de pedidos
  const known = new Map<string, string>();
  let primed = false;
  const startedAt = Date.now();
  watch(
    () => rt.orders.map((o) => `${o.id}:${stateKey(o)}`).join('|'),
    () => {
      const me = session.user;
      if (!me) {
        return;
      }
      for (const o of rt.orders) {
        const prev = known.get(o.id);
        const now = stateKey(o);
        known.set(o.id, now);
        // Pedido sin dueño que el servidor le ofrece al repartidor
        const isOffer =
          me.role === 'driver' && o.status === 'pending' && !o.driverId;
        // Lo que ya existía al abrir la app no es noticia (salvo ofertas, que llegan después)
        if (
          !primed ||
          prev === now ||
          (!prev && !isOffer && o.updatedAt < startedAt)
        ) {
          continue;
        }
        if (me.role === 'admin') {
          if (!prev && o.status === 'pending' && !o.driverId) {
            buzz();
            toast({
              icon: '🆕',
              title: `Nuevo pedido de ${firstName(o.clientName)}`,
              body: `${o.code} · buscando repartidor`,
              to: `/orders/${o.id}`,
            });
          } else if (
            prev?.startsWith('pending:') &&
            prev.endsWith(':') &&
            o.status === 'accepted' &&
            o.driverId
          ) {
            toast({
              icon: '🛵',
              title: `${firstName(o.driverName ?? '')} tomó ${o.code}`,
              to: `/orders/${o.id}`,
            });
          } else if (prev && wasJustRejected(o)) {
            toast({
              icon: '↩️',
              title: `${o.code}: el repartidor lo rechazó`,
              body: 'Asígnalo a otro repartidor',
              to: `/orders/${o.id}`,
            });
          } else if (prev && o.status === 'cancelled') {
            toast({
              icon: '⚠️',
              title: `${o.code}: cancelado`,
              to: `/orders/${o.id}`,
            });
          }
          continue;
        }
        // Repartidor
        if (isOffer && !prev) {
          if (route.path !== '/driver') {
            buzz();
            toast({
              icon: '🛵',
              title: `Pedido disponible · ${o.code}`,
              body: `Recoger: ${o.pickup?.label ?? '—'}`,
              to: '/driver',
            });
          } else {
            buzz();
          }
        } else if (isOffer) {
          // sigue disponible; nada que avisar
        } else if (o.driverId === me.id && o.status === 'pending') {
          buzz();
          toast({
            icon: '🛵',
            title: `Nuevo pedido para ti · ${o.code}`,
            body: `Recoger: ${o.pickup?.label ?? '—'}`,
            to: `/orders/${o.id}`,
          });
        } else if (prev?.endsWith(`:${me.id}`) && o.driverId !== me.id) {
          if (o.status !== 'pending' || !wasJustRejected(o)) {
            toast({
              icon: 'ℹ️',
              title: `${o.code} se asignó a otro repartidor`,
            });
          }
        } else if (
          o.driverId === me.id &&
          prev &&
          (o.status === 'cancelled' || o.status === 'delivered') &&
          !route.path.startsWith(`/orders/${o.id}`) &&
          !route.path.startsWith(`/driver/nav/${o.id}`)
        ) {
          toast({
            icon: o.status === 'cancelled' ? '⚠️' : '✅',
            title:
              o.status === 'cancelled'
                ? `${o.code} fue cancelado`
                : `${o.code} quedó entregado`,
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
