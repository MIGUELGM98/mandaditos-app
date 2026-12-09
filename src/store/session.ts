import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { appConfig } from '@/config/app.config';
import { authApi } from '@/services/backend.service';
import type { LatLng, Role, UserSession } from '@/types';

const HOME: Record<Role, string> = {
  client: '/client',
  driver: '/driver',
  admin: '/admin',
};

/**
 * Sesión por pestaña (sessionStorage): así puedes tener una pestaña con una
 * cuenta y otra pestaña con otra en el mismo navegador.
 */
export const useSessionStore = defineStore(
  'session',
  () => {
    const user = ref<UserSession | null>(null);
    const token = ref<string | null>(null);
    const location = ref<LatLng | null>(null);
    const locationSource = ref<'gps' | 'city'>('city');
    const lastRead = ref<Record<string, number>>({});

    const isClient = computed(() => user.value?.role === 'client');
    const isDriver = computed(() => user.value?.role === 'driver');
    const isAdmin = computed(() => user.value?.role === 'admin');
    const homeRoute = computed(() =>
      user.value ? HOME[user.value.role] : '/'
    );

    function setSession(res: { user: UserSession; token: string }) {
      token.value = res.token;
      user.value = res.user;
      lastRead.value = {};
    }

    async function login(phone: string, password: string) {
      setSession(await authApi.login(phone, password));
    }

    /** Solo clientes: repartidores y administradores reciben su cuenta */
    async function register(name: string, phone: string, password: string) {
      setSession(await authApi.register(name, phone, password));
    }

    function logout() {
      if (token.value) {
        authApi.logout(token.value).catch(() => undefined);
      }
      user.value = null;
      token.value = null;
      lastRead.value = {};
    }

    /** Ubicación del navegador; si no hay permiso usa el centro de la ciudad */
    function locate(): Promise<LatLng> {
      return new Promise((resolve) => {
        const fallback = () => {
          if (!location.value) {
            location.value = { ...appConfig.city.center };
            locationSource.value = 'city';
          }
          resolve(location.value);
        };
        if (!('geolocation' in navigator)) {
          fallback();
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (p) => {
            location.value = {
              lat: p.coords.latitude,
              lng: p.coords.longitude,
            };
            locationSource.value = 'gps';
            resolve(location.value);
          },
          fallback,
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
        );
      });
    }

    function markRead(orderId: string) {
      lastRead.value = { ...lastRead.value, [orderId]: Date.now() };
    }

    return {
      user,
      token,
      location,
      locationSource,
      lastRead,
      isClient,
      isDriver,
      isAdmin,
      homeRoute,
      login,
      register,
      logout,
      locate,
      markRead,
    };
  },
  { persist: { storage: sessionStorage } }
);
