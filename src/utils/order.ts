import type { Order, OrderCategory, OrderStatus } from '@/types';
import { firstName } from './format';

export const ACTIVE_STATUSES: OrderStatus[] = [
  'pending',
  'accepted',
  'delivering',
];
export const TIMELINE: OrderStatus[] = [
  'pending',
  'accepted',
  'delivering',
  'delivered',
];

export const isActive = (o: Order) => ACTIVE_STATUSES.includes(o.status);

export const CATEGORY_META: Record<
  OrderCategory,
  { label: string; icon: string }
> = {
  food: { label: 'Comida', icon: '🌮' },
  pharmacy: { label: 'Farmacia', icon: '💊' },
  grocery: { label: 'Tienda', icon: '🛒' },
  package: { label: 'Paquete', icon: '📦' },
  other: { label: 'Otro', icon: '📝' },
};

export const STATUS_META: Record<OrderStatus, { label: string; tone: string }> =
  {
    pending: {
      label: 'Pendiente',
      tone: 'bg-amber-100 text-amber-800',
    },
    accepted: { label: 'Aceptado', tone: 'bg-blue-100 text-blue-800' },
    delivering: {
      label: 'En camino',
      tone: 'bg-primary-soft text-primary-dark',
    },
    delivered: { label: 'Entregado', tone: 'bg-green-100 text-green-800' },
    rejected: { label: 'Rechazado', tone: 'bg-red-100 text-red-700' },
    cancelled: { label: 'Cancelado', tone: 'bg-gray-100 text-gray-600' },
  };

/** Pedido nuevo del portal que el jefe de grupo aún no asigna */
export const needsDriver = (o: Order) => o.status === 'pending' && !o.driverId;

/** Un repartidor lo rechazó y volvió al jefe de grupo */
export const wasJustRejected = (o: Order) =>
  needsDriver(o) && o.history[o.history.length - 1]?.status === 'rejected';

export function timelineLabel(
  status: OrderStatus,
  o: Order,
  asDriver: boolean
): string {
  switch (status) {
    case 'pending':
      return asDriver ? 'Te asignaron el pedido' : 'Pedido recibido';
    case 'accepted':
      return 'Aceptado · va por el pedido';
    case 'delivering':
      return 'En camino a la entrega';
    case 'delivered':
      return 'Entregado';
    default:
      return STATUS_META[status].label;
  }
}

export function driverHeadline(o: Order): string {
  switch (o.status) {
    case 'pending':
      return 'Nuevo pedido para ti';
    case 'accepted':
      return 'Ve a recoger el pedido';
    case 'delivering':
      return `Lleva el pedido a ${firstName(o.clientName)}`;
    case 'delivered':
      return '¡Entregado! Buen trabajo';
    case 'rejected':
      return 'Rechazaste este pedido';
    case 'cancelled':
      return 'El pedido se canceló';
  }
}

/** Encabezado para el jefe de grupo */
export function adminHeadline(o: Order): string {
  const d = firstName(o.driverName ?? '');
  const c = firstName(o.clientName);
  switch (o.status) {
    case 'pending':
      if (!o.driverId) {
        return wasJustRejected(o)
          ? 'Lo rechazaron: buscando otro repartidor'
          : 'Buscando repartidor…';
      }
      return `Esperando que ${d} acepte`;
    case 'accepted':
      return `${d} va por el pedido`;
    case 'delivering':
      return `${d} va con ${c}`;
    case 'delivered':
      return `Entregado a ${c}`;
    case 'rejected':
      return `${d} rechazó el pedido`;
    case 'cancelled':
      return 'Pedido cancelado';
  }
}
