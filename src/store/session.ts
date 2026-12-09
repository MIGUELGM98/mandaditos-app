import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { appConfig } from '@/config/app.config';
import { createSession } from '@/services/backend.service';
import type { LatLng, Role, UserSession } from '@/types';

/**
 * Sesión por pestaña (sessionStorage): así puedes tener una pestaña como
 * cliente y otra como repartidor en el mismo navegador.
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
    const homeRoute = computed(() =>
      user.value?.role === 'driver' ? '/driver' : '/client'
    );

    /** Crea la sesión en el servidor (el token identifica a esta pestaña) */
    async function login(name: string, role: Role, vehicle?: string) {
      const res = await createSession(name.trim(), role, vehicle?.trim());
      token.value = res.token;
      user.value = res.user;
    }

    function logout() {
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
      homeRoute,
      login,
      logout,
      locate,
      markRead,
    };
  },
  { persist: { storage: sessionStorage } }
);
