<script setup lang="ts">
import { toTypedSchema } from '@vee-validate/zod';
import { useForm } from 'vee-validate';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { z } from 'zod';
import DriverListItem from '@/components/drivers/DriverListItem.vue';
import TopBar from '@/components/layout/TopBar.vue';
import MapView from '@/components/map/MapView.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { backend } from '@/services/backend.service';
import { coordsLabel, reverseGeocode } from '@/services/geocode.service';
import { useRealtimeStore, useSessionStore } from '@/store';
import type { LatLng, OrderCategory } from '@/types';
import { formatMoney } from '@/utils/format';
import { formatDistance, roadDistanceM } from '@/utils/geo';
import { CATEGORY_META, suggestFee } from '@/utils/order';

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const rt = useRealtimeStore();

const driverId = computed(() => String(route.params.driverId));
const driver = computed(() => rt.driverById(driverId.value));
const center = computed(() => session.location ?? appConfig.city.center);

// ---- Lugares (fuera del esquema porque se eligen en el mapa) ----
const dropoff = ref<LatLng>({ ...center.value });
const dropoffLabel = ref('Buscando dirección…');
const pickupMode = ref<'any' | 'place'>('any');
const pickup = ref<LatLng | null>(null);
const pickupLabel = ref('');
const picking = ref<'dropoff' | 'pickup'>('dropoff');
const placeError = ref<string | null>(null);

async function setPlace(kind: 'dropoff' | 'pickup', p: LatLng) {
  placeError.value = null;
  if (kind === 'dropoff') {
    dropoff.value = p;
    dropoffLabel.value = coordsLabel(p);
    dropoffLabel.value = await reverseGeocode(p);
  } else {
    pickup.value = p;
    pickupLabel.value = coordsLabel(p);
    pickupLabel.value = await reverseGeocode(p);
  }
}

function choosePickupMode(mode: 'any' | 'place') {
  pickupMode.value = mode;
  picking.value = mode === 'place' ? 'pickup' : 'dropoff';
  if (mode === 'any') {
    pickup.value = null;
  }
}

onMounted(() => setPlace('dropoff', dropoff.value));

// ---- Formulario ----
const categories = Object.entries(CATEGORY_META) as [
  OrderCategory,
  { label: string; icon: string },
][];

const schema = toTypedSchema(
  z.object({
    category: z.enum(['food', 'pharmacy', 'grocery', 'package', 'other']),
    description: z
      .string()
      .trim()
      .min(5, 'Cuéntale qué necesitas (mínimo 5 letras)')
      .max(300, 'Máximo 300 caracteres'),
    reference: z.string().trim().max(80, 'Máximo 80 caracteres').optional(),
    budget: z.preprocess(
      (v) =>
        v === '' || v === null || v === undefined ? undefined : Number(v),
      z
        .number({ invalid_type_error: 'Escribe una cantidad' })
        .min(0)
        .max(20000, 'Máximo $20,000')
        .optional()
    ),
    payment: z.enum(['cash', 'transfer']),
  })
);

const { defineField, handleSubmit, errors, isSubmitting } = useForm({
  validationSchema: schema,
  initialValues: {
    category: 'food' as const,
    description: '',
    reference: '',
    payment: 'cash' as const,
  },
});
const [category] = defineField('category');
const [description, descriptionAttrs] = defineField('description');
const [reference, referenceAttrs] = defineField('reference');
const [budget, budgetAttrs] = defineField('budget');
const [payment] = defineField('payment');

const tripM = computed(() => {
  if (!driver.value) {
    return 0;
  }
  const first = pickup.value ?? null;
  return first
    ? roadDistanceM(driver.value, first) + roadDistanceM(first, dropoff.value)
    : roadDistanceM(driver.value, dropoff.value) + 1000; // + vuelta a la tienda
});
const fee = computed(() => suggestFee(tripM.value));

const onSubmit = handleSubmit((v) => {
  const u = session.user;
  const d = driver.value;
  if (!u || !d) {
    return;
  }
  if (d.busy) {
    placeError.value = 'Este repartidor acaba de tomar otro pedido.';
    return;
  }
  if (pickupMode.value === 'place' && !pickup.value) {
    placeError.value = 'Toca el mapa para marcar dónde se recoge.';
    picking.value = 'pickup';
    return;
  }
  const order = backend.createOrder({
    clientId: u.id,
    clientName: u.name,
    driverId: d.id,
    driverName: d.name,
    driverVehicle: d.vehicle,
    driverIsBot: d.isBot,
    category: v.category,
    description: v.description,
    pickup: pickup.value ? { ...pickup.value, label: pickupLabel.value } : null,
    dropoff: {
      ...dropoff.value,
      label: v.reference
        ? `${dropoffLabel.value} · ${v.reference}`
        : dropoffLabel.value,
    },
    budget: v.budget ?? null,
    fee: fee.value,
    payment: v.payment,
  });
  router.replace(`/orders/${order.id}`);
});
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <TopBar
      title="Nuevo mandado"
      subtitle="Dile qué necesitas y a dónde te lo lleva"
      back="/client"
    />

    <div
      v-if="!driver"
      class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <div class="text-4xl">😕</div>
      <p class="text-ink-soft">Este repartidor ya no está disponible.</p>
      <AppButton @click="router.push('/client')">Buscar otro</AppButton>
    </div>

    <form v-else class="scroll-area flex-1 space-y-4 p-4" @submit="onSubmit">
      <div class="card p-1.5">
        <DriverListItem
          :driver="driver"
          :distance="roadDistanceM(center, driver)"
        />
      </div>

      <section class="card space-y-4 p-4">
        <div>
          <span class="label">¿Qué tipo de mandado?</span>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="[key, meta] in categories"
              :key="key"
              type="button"
              class="chip border py-1.5 text-sm"
              :class="
                category === key
                  ? 'border-primary bg-primary-soft text-primary-dark'
                  : 'border-gray-200 text-ink-soft'
              "
              @click="category = key"
            >
              {{ meta.icon }} {{ meta.label }}
            </button>
          </div>
        </div>
        <div>
          <label class="label" for="description">¿Qué necesitas?</label>
          <textarea
            id="description"
            v-model="description"
            v-bind="descriptionAttrs"
            rows="3"
            class="input resize-none"
            placeholder="Ej. 3 tacos al pastor con todo y una coca de 600"
          />
          <p v-if="errors.description" class="field-error">
            {{ errors.description }}
          </p>
        </div>
      </section>

      <section class="card space-y-3 p-4">
        <span class="label">¿Dónde se consigue?</span>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="rounded-xl border-2 p-2.5 text-left text-sm"
            :class="
              pickupMode === 'any'
                ? 'border-primary bg-primary-soft'
                : 'border-gray-200'
            "
            @click="choosePickupMode('any')"
          >
            <div class="font-semibold">🛒 Donde sea</div>
            <div class="text-xs text-ink-soft">
              El repartidor elige la tienda
            </div>
          </button>
          <button
            type="button"
            class="rounded-xl border-2 p-2.5 text-left text-sm"
            :class="
              pickupMode === 'place'
                ? 'border-primary bg-primary-soft'
                : 'border-gray-200'
            "
            @click="choosePickupMode('place')"
          >
            <div class="font-semibold">🏪 Lugar específico</div>
            <div class="text-xs text-ink-soft">Lo marcas en el mapa</div>
          </button>
        </div>

        <div class="relative h-56 overflow-hidden rounded-xl">
          <MapView
            :center="center"
            :zoom="15"
            :me="session.location"
            :pickup="pickup"
            :dropoff="dropoff"
            :drivers="[driver]"
            @map-click="(p) => setPlace(picking, p)"
          />
          <div
            class="pointer-events-none absolute inset-x-2 top-2 z-[500] rounded-lg bg-ink/85 px-3 py-1.5 text-center text-xs font-semibold text-white"
          >
            Toca el mapa para marcar
            {{
              picking === 'pickup' ? 'dónde se recoge 🏪' : 'dónde entregar 🏠'
            }}
          </div>
        </div>

        <div class="space-y-2 text-sm">
          <button
            v-if="pickupMode === 'place'"
            type="button"
            class="flex w-full items-start gap-2 rounded-xl border p-2.5 text-left"
            :class="
              picking === 'pickup'
                ? 'border-blue-500 bg-blue-50'
                : 'border-gray-200'
            "
            @click="picking = 'pickup'"
          >
            <span>🏪</span>
            <span class="flex-1">
              <span class="block text-xs font-semibold text-ink-mute"
                >Recoger en</span
              >
              {{ pickup ? pickupLabel : 'Toca el mapa para elegir' }}
            </span>
          </button>
          <button
            type="button"
            class="flex w-full items-start gap-2 rounded-xl border p-2.5 text-left"
            :class="
              picking === 'dropoff'
                ? 'border-primary bg-primary-soft'
                : 'border-gray-200'
            "
            @click="picking = 'dropoff'"
          >
            <span>🏠</span>
            <span class="flex-1">
              <span class="block text-xs font-semibold text-ink-mute"
                >Entregar en</span
              >
              {{ dropoffLabel }}
            </span>
          </button>
          <p v-if="placeError" class="field-error">{{ placeError }}</p>
        </div>

        <div>
          <label class="label" for="reference"
            >Referencias para encontrarte</label
          >
          <input
            id="reference"
            v-model="reference"
            v-bind="referenceAttrs"
            class="input"
            placeholder="Ej. casa azul, portón negro"
          />
          <p v-if="errors.reference" class="field-error">
            {{ errors.reference }}
          </p>
        </div>
      </section>

      <section class="card space-y-4 p-4">
        <div>
          <label class="label" for="budget"
            >Presupuesto para la compra (opcional)</label
          >
          <div class="relative">
            <span
              class="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-mute"
              >$</span
            >
            <input
              id="budget"
              v-model="budget"
              v-bind="budgetAttrs"
              type="number"
              inputmode="numeric"
              min="0"
              class="input pl-7"
              placeholder="Lo que le das para comprar"
            />
          </div>
          <p v-if="errors.budget" class="field-error">{{ errors.budget }}</p>
        </div>
        <div>
          <span class="label">¿Cómo pagas?</span>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="p in [
                { v: 'cash', t: '💵 Efectivo' },
                { v: 'transfer', t: '🏦 Transferencia' },
              ] as const"
              :key="p.v"
              type="button"
              class="rounded-xl border-2 py-2.5 text-sm font-semibold"
              :class="
                payment === p.v
                  ? 'border-primary bg-primary-soft'
                  : 'border-gray-200'
              "
              @click="payment = p.v"
            >
              {{ p.t }}
            </button>
          </div>
        </div>
      </section>

      <section class="card flex items-center justify-between p-4">
        <div>
          <div class="text-xs text-ink-mute">
            Envío sugerido · {{ formatDistance(tripM) }} aprox.
          </div>
          <div class="text-2xl font-extrabold">{{ formatMoney(fee) }}</div>
          <div class="text-[11px] text-ink-mute">
            + el costo de lo que compre
          </div>
        </div>
        <AppButton type="submit" size="lg" :loading="isSubmitting"
          >Enviar solicitud</AppButton
        >
      </section>
    </form>
  </div>
</template>
