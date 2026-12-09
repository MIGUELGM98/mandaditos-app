<script setup lang="ts">
import { ref } from 'vue';
import { searchPlaces } from '@/services/geocode.service';
import type { Place } from '@/types';

/**
 * Dirección escrita + punto en el mapa. El texto es lo que lee el repartidor;
 * el punto (buscado o tocado en el mapa) es a donde lo guía la navegación.
 */
const props = defineProps<{
  id: string;
  label: string;
  icon: string;
  placeholder: string;
  /** El mapa está marcando este punto */
  active: boolean;
  located: boolean;
  error?: string | null;
  /** Mostrar "usar mi ubicación" */
  allowMyLocation?: boolean;
}>();
const text = defineModel<string>({ required: true });
const emit = defineEmits<{
  focus: [];
  pick: [place: Place];
  'my-location': [];
}>();

const results = ref<Place[] | null>(null);
const searching = ref(false);

async function search() {
  emit('focus');
  searching.value = true;
  results.value = await searchPlaces(text.value);
  searching.value = false;
}

function choose(p: Place) {
  text.value = p.label;
  results.value = null;
  emit('pick', p);
}
</script>

<template>
  <div>
    <label class="label" :for="props.id">{{ icon }} {{ label }}</label>
    <div
      class="flex gap-2 rounded-xl transition"
      :class="active && 'ring-2 ring-primary/30'"
    >
      <input
        :id="props.id"
        v-model="text"
        class="input"
        :placeholder="placeholder"
        autocomplete="street-address"
        @focus="emit('focus')"
        @keydown.enter.prevent="search"
      />
      <button
        type="button"
        class="shrink-0 rounded-xl bg-surface px-3.5 text-sm font-semibold text-ink"
        :disabled="searching || text.trim().length < 3"
        @click="search"
      >
        {{ searching ? '…' : '🔍 Buscar' }}
      </button>
    </div>

    <ul
      v-if="results"
      class="mt-1.5 overflow-hidden rounded-xl border border-gray-200 bg-white text-sm shadow-card"
    >
      <li v-for="(r, i) in results" :key="i">
        <button
          type="button"
          class="block w-full px-3 py-2.5 text-left hover:bg-surface"
          @click="choose(r)"
        >
          📍 {{ r.label }}
        </button>
      </li>
      <li v-if="!results.length" class="px-3 py-2.5 text-ink-soft">
        No la encontramos. Toca el mapa para marcar el punto.
      </li>
    </ul>

    <div class="mt-1 flex items-center justify-between gap-2 text-xs">
      <span v-if="error" class="font-medium text-alert">{{ error }}</span>
      <span v-else-if="located" class="font-medium text-success"
        >✓ Marcado en el mapa (puedes arrastrar el pin)</span
      >
      <span v-else class="text-ink-mute"
        >Busca la dirección o toca el mapa para marcarla</span
      >
      <button
        v-if="allowMyLocation"
        type="button"
        class="shrink-0 font-semibold text-primary"
        @click="emit('my-location')"
      >
        📍 Estoy aquí
      </button>
    </div>
  </div>
</template>
