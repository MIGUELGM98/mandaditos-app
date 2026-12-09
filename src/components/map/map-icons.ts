import L from 'leaflet';

export function driverIcon(
  color: string,
  opts: { busy?: boolean; active?: boolean } = {}
) {
  const cls = ['moto-pin', opts.busy && 'is-busy', opts.active && 'is-active']
    .filter(Boolean)
    .join(' ');
  return L.divIcon({
    className: 'map-pin driver-icon',
    html: `<div class="${cls}" style="--c:${color}">🛵</div>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
}

export const meIcon = () =>
  L.divIcon({
    className: 'map-pin',
    html: '<div class="me-dot"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

export function placeIcon(emoji: string, color: string) {
  return L.divIcon({
    className: 'map-pin',
    html: `<div class="place-pin" style="--c:${color}"><span>${emoji}</span></div>`,
    iconSize: [36, 46],
    iconAnchor: [18, 44],
  });
}
