import { createRouter, createWebHistory } from 'vue-router';
import type { Role } from '@/types';
import { useSessionStore } from '@/store';

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean;
    /** Roles que pueden entrar; sin esto, cualquier usuario con sesión */
    roles?: Role[];
  }
}

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'welcome',
      component: () => import('@/views/WelcomeView.vue'),
      meta: { public: true },
    },

    // Cliente
    {
      path: '/client',
      name: 'client-home',
      component: () => import('@/views/client/ClientHomeView.vue'),
      meta: { roles: ['client'] },
    },
    {
      path: '/client/request/:driverId',
      name: 'new-order',
      component: () => import('@/views/client/NewOrderView.vue'),
      meta: { roles: ['client'] },
    },

    // Repartidor
    {
      path: '/driver',
      name: 'driver-home',
      component: () => import('@/views/driver/DriverHomeView.vue'),
      meta: { roles: ['driver'] },
    },

    // Jefe de grupo
    {
      path: '/admin',
      name: 'admin-home',
      component: () => import('@/views/admin/AdminHomeView.vue'),
      meta: { roles: ['admin'] },
    },
    {
      path: '/admin/drivers',
      name: 'admin-drivers',
      component: () => import('@/views/admin/AdminDriversView.vue'),
      meta: { roles: ['admin'] },
    },
    {
      path: '/admin/drivers/new',
      name: 'admin-driver-new',
      component: () => import('@/views/admin/AdminDriverFormView.vue'),
      meta: { roles: ['admin'] },
    },
    {
      path: '/admin/drivers/:id',
      name: 'admin-driver',
      component: () => import('@/views/admin/AdminDriverDetailView.vue'),
      meta: { roles: ['admin'] },
    },

    // Todos (el servidor solo entrega lo que le toca a cada quien)
    {
      path: '/orders',
      name: 'orders',
      component: () => import('@/views/orders/OrdersListView.vue'),
    },
    {
      path: '/orders/:id',
      name: 'order',
      component: () => import('@/views/orders/OrderTrackingView.vue'),
    },
    {
      path: '/orders/:id/chat',
      name: 'chat',
      component: () => import('@/views/orders/ChatView.vue'),
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.beforeEach((to) => {
  const session = useSessionStore();
  if (!session.user || !session.token) {
    return to.meta.public ? true : '/';
  }
  if (
    to.meta.public ||
    (to.meta.roles && !to.meta.roles.includes(session.user.role))
  ) {
    return session.homeRoute;
  }
  return true;
});

export default router;
