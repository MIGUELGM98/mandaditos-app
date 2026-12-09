<script setup lang="ts">
import dayjs from 'dayjs';
import { computed, onMounted, ref, watch } from 'vue';
import BottomNav from '@/components/layout/BottomNav.vue';
import { api } from '@/services/backend.service';
import { useRealtimeStore, useSessionStore } from '@/store';
import type { GroupStats } from '@/types';
import { formatMoney } from '@/utils/format';

const session = useSessionStore();
const rt = useRealtimeStore();

const RANGES = [
  { days: 1, label: 'Hoy' },
  { days: 7, label: '7 días' },
  { days: 30, label: '30 días' },
] as const;
const days = ref<number>(7);
const stats = ref<GroupStats | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
const showTable = ref(false);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    stats.value = await api<GroupStats>(`/admin/stats?days=${days.value}`, {
      token: session.token,
    });
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
onMounted(load);
watch(days, load);
// Se actualiza solo cuando se entrega o cancela algo
watch(
  () =>
    rt.orders.filter(
      (o) => o.status === 'delivered' || o.status === 'cancelled'
    ).length,
  load
);

/** Todos los días del rango, aunque no haya pedidos (en cero) */
const series = computed(() => {
  const byDay = new Map(stats.value?.days.map((d) => [d.day, d]) ?? []);
  return Array.from({ length: days.value }, (_, i) => {
    const day = dayjs()
      .subtract(days.value - 1 - i, 'day')
      .format('YYYY-MM-DD');
    const d = byDay.get(day);
    return {
      day,
      label: dayjs(day).format(days.value > 7 ? 'D' : 'ddd D'),
      long: dayjs(day).format('dddd D [de] MMMM'),
      total: d?.total ?? 0,
      delivered: d?.delivered ?? 0,
      cancelled: d?.cancelled ?? 0,
      earnings: d?.earnings ?? 0,
    };
  });
});

const totals = computed(() => {
  const s = series.value;
  const sum = (k: 'total' | 'delivered' | 'cancelled' | 'earnings') =>
    s.reduce((a, d) => a + d[k], 0);
  const drivers = stats.value?.drivers ?? [];
  const weighted = (k: 'avgDeliveryMin' | 'avgTakeSec') => {
    const rows = drivers.filter((d) => d[k] !== null && d.delivered > 0);
    const n = rows.reduce((a, d) => a + d.delivered, 0);
    return n
      ? Math.round(rows.reduce((a, d) => a + d[k]! * d.delivered, 0) / n)
      : null;
  };
  return {
    total: sum('total'),
    delivered: sum('delivered'),
    cancelled: sum('cancelled'),
    earnings: sum('earnings'),
    avgDeliveryMin: weighted('avgDeliveryMin'),
    avgTakeSec: weighted('avgTakeSec'),
  };
});

const maxDelivered = computed(() =>
  Math.max(1, ...series.value.map((d) => d.delivered))
);
/** Solo se rotula la barra más alta; el resto, en el tooltip y la tabla */
const peakDay = computed(
  () =>
    series.value.reduce(
      (best, d) => (d.delivered > (best?.delivered ?? 0) ? d : best),
      null as (typeof series.value)[number] | null
    )?.day
);
const hovered = ref<string | null>(null);

const tiles = computed(() => [
  { label: 'Pedidos', value: String(totals.value.total) },
  { label: 'Entregados', value: String(totals.value.delivered) },
  { label: 'Cancelados', value: String(totals.value.cancelled) },
  { label: 'Envíos cobrados', value: formatMoney(totals.value.earnings) },
  {
    label: 'Tardan en tomarlo',
    value:
      totals.value.avgTakeSec === null
        ? '—'
        : totals.value.avgTakeSec < 90
          ? `${totals.value.avgTakeSec} s`
          : `${Math.round(totals.value.avgTakeSec / 60)} min`,
  },
  {
    label: 'Entrega promedio',
    value:
      totals.value.avgDeliveryMin === null
        ? '—'
        : `${totals.value.avgDeliveryMin} min`,
  },
]);
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="scroll-area min-h-0 flex-1 space-y-5 p-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-2xl font-extrabold">Estadísticas del grupo</h1>
        <div
          class="flex rounded-xl bg-white p-1 text-sm font-semibold shadow-card"
        >
          <button
            v-for="r in RANGES"
            :key="r.days"
            type="button"
            class="rounded-lg px-3 py-1.5"
            :class="days === r.days ? 'bg-ink text-white' : 'text-ink-soft'"
            @click="days = r.days"
          >
            {{ r.label }}
          </button>
        </div>
      </div>

      <p v-if="error" class="field-error">{{ error }}</p>

      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <div v-for="t in tiles" :key="t.label" class="card px-3.5 py-3">
          <div class="text-[11px] font-semibold text-ink-mute">
            {{ t.label }}
          </div>
          <div class="text-xl font-extrabold">{{ t.value }}</div>
        </div>
      </div>

      <!-- Entregas por día -->
      <section v-if="days > 1" class="card p-4">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-sm font-bold uppercase tracking-wide text-ink-mute">
            Entregas por día
          </h2>
          <button
            type="button"
            class="text-xs font-semibold text-primary"
            @click="showTable = !showTable"
          >
            {{ showTable ? 'Ver gráfica' : 'Ver tabla' }}
          </button>
        </div>

        <div v-if="!showTable" class="relative">
          <div class="flex h-44 items-end gap-[2px] border-b border-gray-200">
            <div
              v-for="d in series"
              :key="d.day"
              class="relative flex h-full flex-1 cursor-default items-end justify-center"
              @mouseenter="hovered = d.day"
              @mouseleave="hovered = null"
            >
              <span
                v-if="d.day === peakDay && d.delivered > 0"
                class="absolute text-xs font-bold text-ink"
                :style="{
                  bottom: `calc(${(d.delivered / maxDelivered) * 100}% + 4px)`,
                }"
                >{{ d.delivered }}</span
              >
              <div
                class="w-full max-w-6 rounded-t bg-primary transition-opacity"
                :class="hovered && hovered !== d.day && 'opacity-50'"
                :style="{
                  height: `${(d.delivered / maxDelivered) * 100}%`,
                  minHeight: d.delivered ? '3px' : '0',
                }"
              />
              <div
                v-if="hovered === d.day"
                class="pointer-events-none absolute bottom-full z-10 mb-1 w-max rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-card"
              >
                <div class="font-semibold capitalize">{{ d.long }}</div>
                <div>
                  {{ d.delivered }} entregados · {{ d.cancelled }} cancelados
                </div>
                <div>{{ formatMoney(d.earnings) }} en envíos</div>
              </div>
            </div>
          </div>
          <div
            class="mt-1 flex gap-[2px] text-center text-[10px] text-ink-mute"
          >
            <span
              v-for="(d, i) in series"
              :key="d.day"
              class="flex-1 capitalize"
            >
              {{
                days <= 7 || i % 5 === 0 || i === series.length - 1
                  ? d.label
                  : ''
              }}
            </span>
          </div>
        </div>

        <table v-else class="w-full text-sm">
          <thead>
            <tr class="text-left text-xs text-ink-mute">
              <th class="py-1 font-semibold">Día</th>
              <th class="py-1 text-right font-semibold">Pedidos</th>
              <th class="py-1 text-right font-semibold">Entregados</th>
              <th class="py-1 text-right font-semibold">Cancelados</th>
              <th class="py-1 text-right font-semibold">Envíos</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="d in [...series].reverse()"
              :key="d.day"
              class="border-t border-gray-100"
            >
              <td class="py-1.5 capitalize">{{ d.long }}</td>
              <td class="py-1.5 text-right">{{ d.total }}</td>
              <td class="py-1.5 text-right font-semibold">{{ d.delivered }}</td>
              <td class="py-1.5 text-right">{{ d.cancelled }}</td>
              <td class="py-1.5 text-right">{{ formatMoney(d.earnings) }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Por repartidor -->
      <section class="card p-4">
        <h2
          class="mb-3 text-sm font-bold uppercase tracking-wide text-ink-mute"
        >
          Por repartidor
        </h2>
        <table v-if="stats?.drivers.length" class="w-full text-sm">
          <thead>
            <tr class="text-left text-xs text-ink-mute">
              <th class="py-1 font-semibold">Repartidor</th>
              <th class="py-1 text-right font-semibold">Entregas</th>
              <th class="py-1 text-right font-semibold">Envíos</th>
              <th class="hidden py-1 text-right font-semibold sm:table-cell">
                Tarda en tomar
              </th>
              <th class="py-1 text-right font-semibold">Entrega prom.</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="d in stats.drivers"
              :key="d.id"
              class="border-t border-gray-100"
            >
              <td class="py-1.5">
                <RouterLink
                  :to="`/admin/drivers/${d.id}`"
                  class="font-semibold"
                >
                  {{ d.name }}
                </RouterLink>
              </td>
              <td class="py-1.5 text-right font-semibold">{{ d.delivered }}</td>
              <td class="py-1.5 text-right">{{ formatMoney(d.earnings) }}</td>
              <td class="hidden py-1.5 text-right sm:table-cell">
                {{ d.avgTakeSec === null ? '—' : `${d.avgTakeSec} s` }}
              </td>
              <td class="py-1.5 text-right">
                {{
                  d.avgDeliveryMin === null ? '—' : `${d.avgDeliveryMin} min`
                }}
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else-if="!loading" class="text-sm text-ink-mute">
          Todavía no hay pedidos en este periodo.
        </p>
      </section>
      <p class="text-center text-xs text-ink-mute">
        "Tarda en tomar": desde que el cliente pide hasta que un repartidor lo
        acepta. "Entrega promedio": desde que pide hasta que se entrega.
      </p>
    </div>
    <BottomNav />
  </div>
</template>
