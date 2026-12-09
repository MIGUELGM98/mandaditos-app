<script setup lang="ts">
import { RouterView } from 'vue-router';
import AppToaster from '@/components/ui/AppToaster.vue';
import { useAppRuntime } from '@/composables/useAppRuntime';
import { appConfig } from '@/config/app.config';
import { backend } from '@/services/backend.service';

useAppRuntime();

const status = backend.status;
</script>

<template>
  <div class="flex h-full w-full items-stretch justify-center gap-12 sm:py-6">
    <!-- Panel de ayuda (solo en pantallas grandes) -->
    <aside class="hidden w-72 flex-col justify-center text-white lg:flex">
      <div class="text-4xl">🛵</div>
      <h1 class="mt-2 text-2xl font-extrabold">{{ appConfig.appName }}</h1>
      <p class="mt-1 text-sm text-white/60">
        Prototipo · {{ appConfig.city.name }}
      </p>
      <ol class="mt-6 space-y-3 text-sm text-white/80">
        <li>
          <b class="text-white">1.</b> Entra como <b>cliente</b> en esta
          pestaña.
        </li>
        <li>
          <b class="text-white">2.</b> Abre otra pestaña y entra como
          <b>repartidor</b>.
        </li>
        <li>
          <b class="text-white">3.</b> Desde el cliente, pídele al repartidor
          marcado <b>EN VIVO</b>.
        </li>
        <li>
          <b class="text-white">4.</b> Acepta en la otra pestaña y sigue la moto
          en el mapa y por chat.
        </li>
      </ol>
      <p class="mt-4 text-xs text-white/50">
        Los demás repartidores son simulados: aceptan, recorren calles reales y
        contestan el chat.
      </p>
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
