<script setup lang="ts">
import { toTypedSchema } from '@vee-validate/zod';
import { useForm } from 'vee-validate';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { z } from 'zod';
import MapView from '@/components/map/MapView.vue';
import PlaceField from '@/components/portal/PlaceField.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { publicApi } from '@/services/backend.service';
import { reverseGeocode, searchPlaces } from '@/services/geocode.service';
import { remainingPath } from '@/services/navigation';
import type {
  Driver,
  LatLng,
  OrderStatus,
  Portal,
  TrackingSnapshot,
} from '@/types';
import { formatMoney, formatTime } from '@/utils/format';
import { distanceM, etaMinutes, formatDistance } from '@/utils/geo';
import { feeFor, tripMeters } from '@/utils/pricing';

const route = useRoute();
const slug = computed(() => String(route.params.slug).toLowerCase());
const TOKEN_KEY = computed(() => `mandaditos.track.${slug.value}`);
const CUSTOMER_KEY = 'mandaditos.customer';

type Screen = 'loading' | 'missing' | 'form' | 'tracking';
const screen = ref<Screen>('loading');
const portal = ref<Portal | null>(null);
const snap = ref<TrackingSnapshot | null>(null);
const thanks = ref(false);

// =====================================================================
// Formulario
// =====================================================================
const saved = JSON.parse(localStorage.getItem(CUSTOMER_KEY) ?? '{}');

const schema = toTypedSchema(
  z.object({
    name: z.string().trim().min(2, 'Escribe tu nombre').max(60),
    phone: z
      .string()
      .transform((v) => v.replace(/\D/g, ''))
      .refine((v) => v.length === 10, 'Escribe tu teléfono a 10 dígitos'),
    notes: z.string().trim().max(500, 'Máximo 500 caracteres').optional(),
  })
);
const { defineField, handleSubmit, errors, isSubmitting } = useForm({
  validationSchema: schema,
  initialValues: {
    name: typeof saved.name === 'string' ? saved.name : '',
    phone: typeof saved.phone === 'string' ? saved.phone : '',
    notes: '',
  },
});
const [name, nameAttrs] = defineField('name');
const [phone, phoneAttrs] = defineField('phone');
const [notes, notesAttrs] = defineField('notes');

type Kind = 'pickup' | 'dropoff';
const text = ref<Record<Kind, string>>({ pickup: '', dropoff: '' });
const point = ref<Record<Kind, LatLng | null>>({
  pickup: null,
  dropoff: null,
});
const placeError = ref<Record<Kind, string | null>>({
  pickup: null,
  dropoff: null,
});
const picking = ref<Kind>('pickup');
const serverError = ref<string | null>(null);
const formMap = ref<InstanceType<typeof MapView> | null>(null);

async function setPoint(kind: Kind, p: LatLng, fillText = true) {
  point.value = { ...point.value, [kind]: p };
  placeError.value = { ...placeError.value, [kind]: null };
  if (fillText && !text.value[kind].trim()) {
    text.value = { ...text.value, [kind]: await reverseGeocode(p) };
  }
}

function onMapClick(p: LatLng) {
  void setPoint(picking.value, p);
  // Marcado recoger: lo natural es seguir con la entrega
  if (picking.value === 'pickup' && !point.value.dropoff) {
    picking.value = 'dropoff';
  }
}

function onPick(kind: Kind, p: LatLng) {
  void setPoint(kind, p, false);
  formMap.value?.flyTo(p, 16);
}

function myLocation() {
  picking.value = 'dropoff';
  navigator.geolocation?.getCurrentPosition(
    (pos) => {
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      text.value = { ...text.value, dropoff: '' };
      void setPoint('dropoff', p);
      formMap.value?.flyTo(p, 16);
    },
    () => {
      placeError.value = {
        ...placeError.value,
        dropoff: 'No pudimos leer tu ubicación: búscala o toca el mapa',
      };
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

const estimate = computed(() => {
  const { pickup, dropoff } = point.value;
  if (!pickup || !dropoff) {
    return null;
  }
  const m = tripMeters(pickup, dropoff);
  return { meters: m, fee: feeFor(m) };
});

/** Si escribió la dirección pero no la marcó, intentar encontrarla */
async function ensurePoint(kind: Kind): Promise<boolean> {
  if (!text.value[kind].trim()) {
    placeError.value = { ...placeError.value, [kind]: 'Escribe la dirección' };
    return false;
  }
  if (point.value[kind]) {
    return true;
  }
  const [first] = await searchPlaces(text.value[kind]);
  if (first) {
    point.value = { ...point.value, [kind]: first };
    return true;
  }
  placeError.value = {
    ...placeError.value,
    [kind]: 'No encontramos esa dirección: toca el mapa para marcarla',
  };
  picking.value = kind;
  return false;
}

const onSubmit = handleSubmit(async (v) => {
  serverError.value = null;
  const okPickup = await ensurePoint('pickup');
  const okDropoff = await ensurePoint('dropoff');
  if (!okPickup || !okDropoff) {
    return;
  }
  try {
    const res = await publicApi.createOrder(slug.value, {
      name: v.name,
      phone: v.phone,
      notes: v.notes ?? '',
      pickup: { ...point.value.pickup!, label: text.value.pickup.trim() },
      dropoff: { ...point.value.dropoff!, label: text.value.dropoff.trim() },
    });
    localStorage.setItem(TOKEN_KEY.value, res.trackingToken);
    localStorage.setItem(
      CUSTOMER_KEY,
      JSON.stringify({ name: v.name, phone: v.phone })
    );
    showTracking(res);
  } catch (e) {
    serverError.value = (e as Error).message;
  }
});

function resetForm() {
  text.value = { pickup: '', dropoff: '' };
  point.value = { pickup: null, dropoff: null };
  placeError.value = { pickup: null, dropoff: null };
  notes.value = '';
  picking.value = 'pickup';
  serverError.value = null;
}

// =====================================================================
// Seguimiento
// =====================================================================
let pollTimer: number | undefined;
const trackMap = ref<InstanceType<typeof MapView> | null>(null);
const acting = ref(false);
const actionError = ref<string | null>(null);

const order = computed(() => snap.value?.order ?? null);
const active = computed(
  () =>
    !!order.value &&
    ['pending', 'accepted', 'delivering', 'rejected'].includes(
      order.value.status
    )
);

function showTracking(s: TrackingSnapshot) {
  snap.value = s;
  portal.value = s.portal.slug ? s.portal : portal.value;
  screen.value = 'tracking';
  schedulePoll();
}

function schedulePoll() {
  window.clearTimeout(pollTimer);
  if (screen.value === 'tracking' && active.value) {
    pollTimer = window.setTimeout(poll, 3000);
  }
}

async function poll() {
  const token = localStorage.getItem(TOKEN_KEY.value);
  if (!token) {
    return;
  }
  try {
    snap.value = await publicApi.track(token);
  } catch (e) {
    if ((e as { status?: number }).status === 404) {
      localStorage.removeItem(TOKEN_KEY.value);
      screen.value = 'form';
      return;
    }
  }
  schedulePoll();
}

async function act(action: 'cancel' | 'received') {
  const token = localStorage.getItem(TOKEN_KEY.value);
  const ask =
    action === 'cancel'
      ? '¿Cancelar tu pedido?'
      : '¿Ya recibiste tu pedido? Se marcará como entregado.';
  if (!token || !window.confirm(ask)) {
    return;
  }
  acting.value = true;
  actionError.value = null;
  try {
    snap.value = await publicApi.action(token, action);
    if (action === 'received') {
      newOrder(true);
    }
  } catch (e) {
    actionError.value = (e as Error).message;
  } finally {
    acting.value = false;
  }
}

/** Cerrar el pedido en este teléfono y volver al formulario */
function newOrder(gracias = false) {
  window.clearTimeout(pollTimer);
  localStorage.removeItem(TOKEN_KEY.value);
  snap.value = null;
  resetForm();
  thanks.value = gracias;
  screen.value = 'form';
}

const driverPos = computed(() => snap.value?.driver ?? null);
const driverMarker = computed<Driver[]>(() =>
  driverPos.value
    ? [
        {
          id: 'driver',
          name: order.value?.driverName ?? 'Repartidor',
          vehicle: order.value?.driverVehicle ?? 'Moto',
          rating: 5,
          trips: 0,
          online: true,
          busy: false,
          lastSeen: Date.now(),
          isBot: false,
          avatarColor: '#FF5A1F',
          ...driverPos.value,
        },
      ]
    : []
);
const shownRoute = computed(() => {
  const r = order.value?.route;
  if (!r?.length || !active.value) {
    return null;
  }
  return driverPos.value ? remainingPath(r, driverPos.value) : r;
});
const etaMin = computed(() => {
  const path = shownRoute.value;
  if (!path || path.length < 2) {
    return null;
  }
  let m = 0;
  for (let i = 1; i < path.length; i++) {
    m += distanceM(path[i - 1], path[i]);
  }
  return { min: etaMinutes(m), meters: m };
});

const headline = computed(() => {
  const o = order.value;
  if (!o) {
    return { title: '', sub: '' };
  }
  const d = o.driverName ?? 'Tu repartidor';
  const map: Record<OrderStatus, { title: string; sub: string }> = {
    pending: o.driverName
      ? { title: 'Confirmando repartidor…', sub: `Le avisamos a ${d}.` }
      : {
          title: '¡Recibimos tu pedido!',
          sub: 'Avisamos a los repartidores cerca; el primero que lo acepte va por él.',
        },
    rejected: {
      title: '¡Recibimos tu pedido!',
      sub: 'Avisamos a los repartidores cerca; el primero que lo acepte va por él.',
    },
    accepted: {
      title: `${d} va por tu pedido`,
      sub: `Recogiendo en ${o.pickup?.label ?? 'el punto indicado'}`,
    },
    delivering: {
      title: `${d} va en camino 🛵`,
      sub: etaMin.value
        ? `Llega en unos ${etaMin.value.min} min · ${formatDistance(etaMin.value.meters)}`
        : 'Ya lleva tu pedido',
    },
    delivered: {
      title: '¡Pedido entregado!',
      sub: 'Gracias por pedir con nosotros.',
    },
    cancelled: { title: 'Pedido cancelado', sub: 'Puedes hacer uno nuevo.' },
  };
  return map[o.status];
});

const steps = computed(() => {
  const o = order.value;
  if (!o) {
    return [];
  }
  const at = new Map(o.history.map((h) => [h.status, h.at]));
  return (
    [
      ['pending', 'Pedido recibido'],
      ['accepted', 'Repartidor en camino a recoger'],
      ['delivering', 'Tu pedido va en camino'],
      ['delivered', 'Entregado'],
    ] as const
  ).map(([status, label]) => ({ status, label, at: at.get(status) }));
});

// Encuadrar el mapa al cambiar de estado o cuando aparece el repartidor
watch(
  () => [screen.value, order.value?.status, !!driverPos.value] as const,
  () => {
    const o = order.value;
    if (screen.value !== 'tracking' || !o) {
      return;
    }
    window.setTimeout(
      () =>
        trackMap.value?.fitPoints(
          [
            driverPos.value,
            o.status === 'delivering' ? null : o.pickup,
            o.dropoff,
          ],
          30
        ),
      80
    );
  }
);

const whatsapp = computed(() =>
  portal.value?.phone ? `https://wa.me/52${portal.value.phone}` : null
);

// =====================================================================
// Inicio
// =====================================================================
onMounted(async () => {
  try {
    portal.value = (await publicApi.portal(slug.value)).portal;
    document.title = `${portal.value.name} · Pide tu mandado`;
  } catch {
    screen.value = 'missing';
    return;
  }
  const token = localStorage.getItem(TOKEN_KEY.value);
  if (token) {
    try {
      showTracking(await publicApi.track(token));
      return;
    } catch {
      localStorage.removeItem(TOKEN_KEY.value);
    }
  }
  screen.value = 'form';
});

onBeforeUnmount(() => window.clearTimeout(pollTimer));
</script>

<template>
  <div class="scroll-area h-full bg-surface">
    <div class="mx-auto flex min-h-full max-w-md flex-col bg-white shadow-card">
      <!-- Encabezado -->
      <header
        class="bg-gradient-to-br from-primary to-primary-dark px-5 pb-8 pt-6 text-white"
      >
        <div class="flex items-center gap-3">
          <div
            class="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-2xl"
          >
            🛵
          </div>
          <div class="min-w-0 flex-1">
            <h1 class="text-2xl font-extrabold leading-tight">
              {{ portal?.name ?? appConfig.appName }}
            </h1>
            <p class="text-sm text-white/85">
              Mandados en {{ appConfig.city.name }}
            </p>
          </div>
          <a
            v-if="whatsapp"
            :href="whatsapp"
            target="_blank"
            rel="noopener"
            class="rounded-full bg-white/20 px-3 py-1.5 text-xs font-bold"
            >💬 WhatsApp</a
          >
        </div>
      </header>

      <main class="-mt-4 flex-1 rounded-t-3xl bg-white px-5 pb-8 pt-5">
        <!-- Cargando / no existe -->
        <div
          v-if="screen === 'loading'"
          class="py-16 text-center text-ink-mute"
        >
          Cargando…
        </div>
        <div v-else-if="screen === 'missing'" class="py-16 text-center">
          <div class="text-4xl">🤔</div>
          <p class="mt-2 font-semibold">Este link no existe</p>
          <p class="text-sm text-ink-soft">
            Revisa que esté bien escrito o pide el link de nuevo por WhatsApp.
          </p>
        </div>

        <!-- Formulario -->
        <form
          v-else-if="screen === 'form'"
          class="space-y-4"
          novalidate
          @submit="onSubmit"
        >
          <div
            v-if="thanks"
            class="rounded-2xl bg-green-50 p-3 text-center text-sm font-semibold text-green-800"
          >
            ✅ ¡Gracias! Tu pedido quedó entregado. ¿Otro mandado?
          </div>
          <div>
            <h2 class="text-xl font-extrabold">Pide tu mandado</h2>
            <p class="text-sm text-ink-soft">
              Sin registrarte. Lo sigues en tiempo real desde aquí.
            </p>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="label" for="name">Tu nombre</label>
              <input
                id="name"
                v-model="name"
                v-bind="nameAttrs"
                class="input"
                placeholder="Nombre"
                autocomplete="name"
              />
              <p v-if="errors.name" class="field-error">{{ errors.name }}</p>
            </div>
            <div>
              <label class="label" for="phone">Teléfono</label>
              <input
                id="phone"
                v-model="phone"
                v-bind="phoneAttrs"
                class="input"
                type="tel"
                inputmode="tel"
                placeholder="10 dígitos"
                autocomplete="tel-national"
              />
              <p v-if="errors.phone" class="field-error">{{ errors.phone }}</p>
            </div>
          </div>

          <PlaceField
            id="pickup"
            v-model="text.pickup"
            label="¿Dónde recogemos?"
            icon="🏪"
            placeholder="Ej. Farmacia Guadalajara, Juárez"
            :active="picking === 'pickup'"
            :located="!!point.pickup"
            :error="placeError.pickup"
            @focus="picking = 'pickup'"
            @pick="(p) => onPick('pickup', p)"
          />
          <PlaceField
            id="dropoff"
            v-model="text.dropoff"
            label="¿A dónde lo llevamos?"
            icon="🏠"
            placeholder="Calle, número y colonia"
            :active="picking === 'dropoff'"
            :located="!!point.dropoff"
            :error="placeError.dropoff"
            allow-my-location
            @focus="picking = 'dropoff'"
            @pick="(p) => onPick('dropoff', p)"
            @my-location="myLocation"
          />

          <div>
            <div
              class="mb-1.5 grid grid-cols-2 rounded-xl bg-surface p-1 text-xs font-semibold"
            >
              <button
                v-for="k in [
                  { v: 'pickup', t: '🏪 Marcar recoger' },
                  { v: 'dropoff', t: '🏠 Marcar entrega' },
                ] as const"
                :key="k.v"
                type="button"
                class="rounded-lg py-1.5 transition"
                :class="
                  picking === k.v
                    ? 'bg-white text-ink shadow-sm'
                    : 'text-ink-mute'
                "
                @click="picking = k.v"
              >
                {{ k.t }}
              </button>
            </div>
            <div class="h-60 overflow-hidden rounded-2xl">
              <MapView
                ref="formMap"
                :center="appConfig.city.center"
                :zoom="14"
                :pickup="point.pickup"
                :dropoff="point.dropoff"
                :route="
                  point.pickup && point.dropoff
                    ? [point.pickup, point.dropoff]
                    : null
                "
                editable-places
                @map-click="onMapClick"
                @place-drag="(k, p) => setPoint(k, p, false)"
              />
            </div>
            <p class="mt-1 text-center text-xs text-ink-mute">
              Toca el mapa para marcar
              {{ picking === 'pickup' ? 'dónde recoger' : 'dónde entregar' }}
            </p>
          </div>

          <div>
            <label class="label" for="notes">Nota para el pedido</label>
            <textarea
              id="notes"
              v-model="notes"
              v-bind="notesAttrs"
              class="input min-h-[84px] resize-none"
              placeholder="Ej. 2 medicinas a nombre de Ana; casa azul con portón negro"
            />
            <p v-if="errors.notes" class="field-error">{{ errors.notes }}</p>
          </div>

          <div
            v-if="estimate"
            class="flex items-center justify-between rounded-2xl bg-primary-soft px-4 py-3"
          >
            <div class="text-sm text-ink-soft">
              Envío aprox. · {{ formatDistance(estimate.meters) }}
            </div>
            <div class="text-xl font-extrabold">
              {{ formatMoney(estimate.fee) }}
            </div>
          </div>

          <p
            v-if="serverError"
            class="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-alert"
          >
            {{ serverError }}
          </p>

          <AppButton type="submit" size="lg" block :loading="isSubmitting">
            Pedir mandado
          </AppButton>
          <p class="text-center text-xs text-ink-mute">
            Pagas en efectivo al recibir.
          </p>
        </form>

        <!-- Seguimiento -->
        <div v-else-if="order" class="space-y-4">
          <div>
            <div class="text-xs font-semibold text-ink-mute">
              Pedido {{ order.code }}
            </div>
            <h2 class="text-2xl font-extrabold leading-tight">
              {{ headline.title }}
            </h2>
            <p class="text-sm text-ink-soft">{{ headline.sub }}</p>
          </div>

          <div class="h-72 overflow-hidden rounded-2xl">
            <MapView
              ref="trackMap"
              :center="order.dropoff"
              :drivers="driverMarker"
              :pickup="order.status === 'delivering' ? null : order.pickup"
              :dropoff="order.dropoff"
              :route="shownRoute"
              route-variant="nav"
            />
          </div>

          <ol class="space-y-2">
            <li
              v-for="s in steps"
              :key="s.status"
              class="flex items-center gap-3 text-sm"
              :class="s.at ? 'font-semibold text-ink' : 'text-ink-mute'"
            >
              <span
                class="flex h-5 w-5 items-center justify-center rounded-full border-2 text-[10px] text-white"
                :class="s.at ? 'border-primary bg-primary' : 'border-gray-300'"
                >{{ s.at ? '✓' : '' }}</span
              >
              <span class="flex-1">{{ s.label }}</span>
              <span v-if="s.at" class="text-xs font-normal text-ink-mute">{{
                formatTime(s.at)
              }}</span>
            </li>
          </ol>

          <div class="space-y-2 rounded-2xl bg-surface p-3.5 text-sm">
            <p>🏪 <b>Recoger:</b> {{ order.pickup?.label }}</p>
            <p>🏠 <b>Entregar:</b> {{ order.dropoff.label }}</p>
            <p v-if="order.notes">📝 {{ order.notes }}</p>
            <p>
              💵 <b>{{ formatMoney(order.fee) }}</b> de envío, en efectivo
            </p>
          </div>

          <p
            v-if="actionError"
            class="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-alert"
          >
            {{ actionError }}
          </p>

          <div class="space-y-2">
            <AppButton
              v-if="
                order.status === 'accepted' || order.status === 'delivering'
              "
              variant="success"
              size="lg"
              block
              :loading="acting"
              @click="act('received')"
            >
              ✅ Ya recibí mi pedido
            </AppButton>
            <AppButton v-if="!active" size="lg" block @click="newOrder()">
              Hacer otro pedido
            </AppButton>
            <AppButton
              v-if="order.status === 'pending' || order.status === 'rejected'"
              variant="danger"
              block
              :loading="acting"
              @click="act('cancel')"
            >
              Cancelar pedido
            </AppButton>
            <p v-if="active" class="text-center text-xs text-ink-mute">
              Para hacer otro pedido, primero marca este como recibido.
            </p>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>
