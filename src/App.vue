<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router';
import AppToaster from '@/components/ui/AppToaster.vue';
import { useAppRuntime } from '@/composables/useAppRuntime';
import { appConfig } from '@/config/app.config';
import { backend } from '@/services/backend.service';
import { useSessionStore } from '@/store';

useAppRuntime();

const session = useSessionStore();
const status = backend.status;
const route = useRoute();
</script>

<template>
  <!-- Portal de clientes: página sola, sin sesión ni conexión en tiempo real -->
  <div v-if="route.meta.open" class="h-full w-full bg-surface">
    <RouterView />
  </div>

  <!-- Jefe de grupo: panel a pantalla completa -->
  <div
    v-else-if="session.isAdmin"
    class="relative flex h-full w-full flex-col overflow-hidden bg-surface"
  >
    <div
      v-if="status === 'offline' || status === 'connecting'"
      class="z-[2100] shrink-0 bg-amber-400 py-1 text-center text-xs font-semibold text-amber-950"
    >
      {{
        status === 'connecting'
          ? 'Conectando con el servidor…'
          : 'Sin conexión · reintentando…'
      }}
    </div>
    <div class="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col">
      <RouterView />
    </div>
    <AppToaster />
  </div>

  <div
    v-else
    class="flex h-full w-full items-stretch justify-center gap-12 sm:py-6"
  >
    <!-- Panel de ayuda (solo en pantallas grandes) -->
    <aside class="hidden w-72 flex-col justify-center text-white lg:flex">
      <div class="text-4xl">🛵</div>
      <h1 class="mt-2 text-2xl font-extrabold">{{ appConfig.appName }}</h1>
      <p class="mt-1 text-sm text-white/60">{{ appConfig.city.name }}</p>
      <ul class="mt-6 space-y-3 text-sm text-white/80">
        <li>
          <b class="text-white">Clientes:</b> no tienen cuenta; piden desde el
          link de su servicio (por ejemplo /encorto) que les mandan por
          WhatsApp.
        </li>
        <li>
          <b class="text-white">Repartidores:</b> entran con el teléfono y la
          contraseña que les dio su jefe de grupo.
        </li>
        <li>
          <b class="text-white">Jefes de grupo:</b> reciben los pedidos de su
          link, los asignan y ven a sus repartidores en el mapa.
        </li>
      </ul>
    </aside>

    <!-- "Teléfono" -->
    <div
      class="relative flex h-full w-full max-w-[430px] flex-col overflow-hidden bg-surface sm:rounded-[36px] sm:border-[10px] sm:border-black sm:shadow-2xl"
    >
      <div
        v-if="status === 'offline' || status === 'connecting'"
        class="z-[2100] shrink-0 bg-amber-400 py-1 text-center text-xs font-semibold text-amber-950"
      >
        {{
          status === 'connecting'
            ? 'Conectando con el servidor…'
            : 'Sin conexión · reintentando…'
        }}
      </div>
      <RouterView />
      <AppToaster />
    </div>
  </div>
</template>
