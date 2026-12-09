import { createRouter, createWebHistory } from 'vue-router';
import type { Role } from '@/types';
import { useSessionStore } from '@/store';

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean;
    role?: Role;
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
    {
      path: '/client',
      name: 'client-home',
      component: () => import('@/views/client/ClientHomeView.vue'),
      meta: { role: 'client' },
    },
    {
      path: '/client/request/:driverId',
      name: 'new-order',
      component: () => import('@/views/client/NewOrderView.vue'),
      meta: { role: 'client' },
    },
    {
      path: '/driver',
      name: 'driver-home',
      component: () => import('@/views/driver/DriverHomeView.vue'),
      meta: { role: 'driver' },
    },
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
  if (!session.user) {
    return to.meta.public ? true : '/';
  }
  if (to.meta.public || (to.meta.role && to.meta.role !== session.user.role)) {
    return session.homeRoute;
  }
  return true;
});

export default router;
