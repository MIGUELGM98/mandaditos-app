<script setup lang="ts">
import L from 'leaflet';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { appConfig } from '@/config/app.config';
import type { Driver, LatLng } from '@/types';
import { driverIcon, meIcon, placeIcon } from './map-icons';

const props = withDefaults(
  defineProps<{
    center: LatLng;
    zoom?: number;
    me?: LatLng | null;
    drivers?: Driver[];
    selectedId?: string | null;
    pickup?: LatLng | null;
    dropoff?: LatLng | null;
    route?: LatLng[] | null;
    /** Cuánto subir los controles (créditos) si una hoja tapa la parte de abajo */
    controlsBottom?: string;
    /** "nav": línea sólida tipo navegador; "dashed": punteada */
    routeVariant?: 'dashed' | 'nav';
    /** Si se da, el mapa se mantiene centrado en este punto (modo navegación) */
    follow?: LatLng | null;
    /** Los pines de recoger/entregar se pueden arrastrar */
    editablePlaces?: boolean;
  }>(),
  {
    zoom: appConfig.map.defaultZoom,
    me: null,
    drivers: () => [],
    selectedId: null,
    pickup: null,
    dropoff: null,
    route: null,
    controlsBottom: '0px',
    routeVariant: 'dashed',
    follow: null,
    editablePlaces: false,
  }
);

const emit = defineEmits<{
  'select-driver': [id: string];
  'map-click': [point: LatLng];
  /** El usuario movió el mapa con el dedo (para dejar de seguir) */
  'user-move': [];
  'place-drag': [kind: 'pickup' | 'dropoff', point: LatLng];
}>();

const el = ref<HTMLDivElement | null>(null);

// Objetos de Leaflet fuera de la reactividad de Vue
let map: L.Map | null = null;
let meMarker: L.Marker | null = null;
let pickupMarker: L.Marker | null = null;
let dropoffMarker: L.Marker | null = null;
let routeLine: L.Polyline | null = null;
let routeCasing: L.Polyline | null = null;
let resizeObserver: ResizeObserver | null = null;
const driverMarkers = new Map<string, { marker: L.Marker; key: string }>();

const ll = (p: LatLng): L.LatLngExpression => [p.lat, p.lng];

function syncDrivers() {
  if (!map) {
    return;
  }
  const ids = new Set(props.drivers.map((d) => d.id));
  for (const [id, entry] of driverMarkers) {
    if (!ids.has(id)) {
      entry.marker.remove();
      driverMarkers.delete(id);
    }
  }
  for (const d of props.drivers) {
    const active = d.id === props.selectedId;
    const key = `${d.avatarColor}|${d.busy}|${active}`;
    const entry = driverMarkers.get(d.id);
    if (entry) {
      entry.marker.setLatLng(ll(d));
      if (entry.key !== key) {
        entry.marker.setIcon(
          driverIcon(d.avatarColor, { busy: d.busy, active })
        );
        entry.key = key;
      }
      entry.marker.setZIndexOffset(active ? 1000 : 0);
    } else {
      const marker = L.marker(ll(d), {
        icon: driverIcon(d.avatarColor, { busy: d.busy, active }),
        zIndexOffset: active ? 1000 : 0,
      })
        .on('click', () => emit('select-driver', d.id))
        .addTo(map);
      driverMarkers.set(d.id, { marker, key });
    }
  }
}

function syncSingle(
  current: L.Marker | null,
  point: LatLng | null,
  make: () => L.Marker
): L.Marker | null {
  if (!map) {
    return current;
  }
  if (!point) {
    current?.remove();
    return null;
  }
  if (current) {
    current.setLatLng(ll(point));
    return current;
  }
  return make().addTo(map);
}

function syncMe() {
  meMarker = syncSingle(meMarker, props.me, () =>
    L.marker(ll(props.me!), { icon: meIcon(), interactive: false })
  );
}

function placeMarker(kind: 'pickup' | 'dropoff', point: LatLng) {
  const marker = L.marker(ll(point), {
    icon:
      kind === 'pickup'
        ? placeIcon('🏪', '#2563EB')
        : placeIcon('🏠', '#FF5A1F'),
    interactive: props.editablePlaces,
    draggable: props.editablePlaces,
    zIndexOffset: 500,
  });
  marker.on('dragend', () => {
    const p = marker.getLatLng();
    emit('place-drag', kind, { lat: p.lat, lng: p.lng });
  });
  return marker;
}

function syncPlaces() {
  pickupMarker = syncSingle(pickupMarker, props.pickup, () =>
    placeMarker('pickup', props.pickup!)
  );
  dropoffMarker = syncSingle(dropoffMarker, props.dropoff, () =>
    placeMarker('dropoff', props.dropoff!)
  );
}

function syncRoute() {
  if (!map) {
    return;
  }
  const path =
    props.route && props.route.length > 1 ? props.route.map(ll) : null;
  if (!path) {
    routeLine?.remove();
    routeCasing?.remove();
    routeLine = routeCasing = null;
    return;
  }
  if (routeLine) {
    routeLine.setLatLngs(path);
    routeCasing?.setLatLngs(path);
    return;
  }
  if (props.routeVariant === 'nav') {
    // Borde oscuro + línea azul, como los navegadores
    routeCasing = L.polyline(path, {
      color: '#1E3A8A',
      weight: 10,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(map);
    routeLine = L.polyline(path, {
      color: '#3B82F6',
      weight: 6,
      opacity: 1,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(map);
  } else {
    routeLine = L.polyline(path, {
      color: '#FF5A1F',
      weight: 5,
      opacity: 0.85,
      lineCap: 'round',
      dashArray: '1 9',
      interactive: false,
    }).addTo(map);
  }
}

function syncFollow() {
  if (map && props.follow) {
    map.panTo(ll(props.follow), { animate: true, duration: 0.8 });
  }
}

onMounted(() => {
  if (!el.value) {
    return;
  }
  map = L.map(el.value, { zoomControl: false }).setView(
    ll(props.center),
    props.zoom
  );
  L.tileLayer(appConfig.map.tileUrl, {
    attribution: appConfig.map.attribution,
    maxZoom: 19,
  }).addTo(map);
  map.attributionControl.setPrefix(false);
  map.on('click', (e: L.LeafletMouseEvent) =>
    emit('map-click', { lat: e.latlng.lat, lng: e.latlng.lng })
  );
  map.on('dragstart', () => emit('user-move'));
  // Evita que los marcadores "se deslicen" al hacer zoom
  map.on('zoomstart', () => el.value?.classList.add('no-marker-anim'));
  map.on('zoomend', () =>
    window.setTimeout(() => el.value?.classList.remove('no-marker-anim'), 60)
  );
  resizeObserver = new ResizeObserver(() => map?.invalidateSize());
  resizeObserver.observe(el.value);

  syncDrivers();
  syncMe();
  syncPlaces();
  syncRoute();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  if (map) {
    // Leaflet termina la animación de zoom con un setTimeout; si el mapa ya se
    // destruyó truena (_leaflet_pos). Marcarla como terminada lo evita.
    map.stop();
    (map as unknown as { _animatingZoom: boolean })._animatingZoom = false;
    map.off();
    map.remove();
  }
  map = null;
  driverMarkers.clear();
  meMarker = pickupMarker = dropoffMarker = null;
  routeLine = routeCasing = null;
});

watch(() => props.drivers, syncDrivers, { deep: true });
watch(() => props.selectedId, syncDrivers);
watch(() => props.me, syncMe, { deep: true });
watch(() => [props.pickup, props.dropoff], syncPlaces, { deep: true });
watch(() => props.route, syncRoute);
watch(() => props.follow, syncFollow, { deep: true });

function fitPoints(points: (LatLng | null | undefined)[], bottomPad = 60) {
  const pts = points.filter((p): p is LatLng => !!p);
  if (!map || !pts.length) {
    return;
  }
  if (pts.length === 1) {
    map.setView(ll(pts[0]), Math.max(map.getZoom(), 15));
    return;
  }
  map.fitBounds(L.latLngBounds(pts.map(ll)), {
    paddingTopLeft: [40, 90],
    paddingBottomRight: [40, bottomPad],
    maxZoom: 16,
  });
}

function flyTo(p: LatLng, zoom?: number) {
  map?.flyTo(ll(p), zoom ?? map.getZoom(), { duration: 0.6 });
}

defineExpose({ fitPoints, flyTo });
</script>

<template>
  <div
    ref="el"
    class="isolate h-full w-full bg-[#E9EEF2]"
    :style="{ '--controls-bottom': controlsBottom }"
  />
</template>
