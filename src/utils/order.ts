import { appConfig } from '@/config/app.config';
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
      label: 'Esperando respuesta',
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

export function timelineLabel(
  status: OrderStatus,
  o: Order,
  asDriver: boolean
): string {
  switch (status) {
    case 'pending':
      return asDriver ? 'Solicitud recibida' : 'Solicitud enviada';
    case 'accepted':
      return o.pickup
        ? 'Aceptado · va por el pedido'
        : 'Aceptado · consiguiendo el pedido';
    case 'delivering':
      return 'En camino a la entrega';
    case 'delivered':
      return 'Entregado';
    default:
      return STATUS_META[status].label;
  }
}

export function clientHeadline(o: Order): string {
  const d = firstName(o.driverName);
  switch (o.status) {
    case 'pending':
      return `Esperando que ${d} acepte…`;
    case 'accepted':
      return o.pickup
        ? `${d} va por tu pedido`
        : `${d} está consiguiendo tu pedido`;
    case 'delivering':
      return `${d} va hacia ti`;
    case 'delivered':
      return '¡Pedido entregado!';
    case 'rejected':
      return `${d} no pudo tomar tu pedido`;
    case 'cancelled':
      return 'Cancelaste este pedido';
  }
}

export function driverHeadline(o: Order): string {
  switch (o.status) {
    case 'pending':
      return 'Nueva solicitud';
    case 'accepted':
      return o.pickup ? 'Ve a recoger el pedido' : 'Consigue el pedido';
    case 'delivering':
      return `Lleva el pedido a ${firstName(o.clientName)}`;
    case 'delivered':
      return '¡Entregado! Buen trabajo';
    case 'rejected':
      return 'Rechazaste esta solicitud';
    case 'cancelled':
      return 'El cliente canceló el pedido';
  }
}

/** Tarifa sugerida a partir de la distancia por calle */
export function suggestFee(meters: number): number {
  const { baseFee, perKm, minFee } = appConfig.pricing;
  const raw = baseFee + (meters / 1000) * perKm;
  return Math.max(minFee, Math.round(raw / 5) * 5);
}

/** Encabezado para el jefe de grupo */
export function adminHeadline(o: Order): string {
  const d = firstName(o.driverName);
  const c = firstName(o.clientName);
  switch (o.status) {
    case 'pending':
      return `Esperando que ${d} acepte`;
    case 'accepted':
      return o.pickup
        ? `${d} va por el pedido`
        : `${d} está consiguiendo el pedido`;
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
