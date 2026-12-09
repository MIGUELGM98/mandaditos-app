export type Role = 'client' | 'driver' | 'admin';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Place extends LatLng {
  label: string;
}

export interface UserSession {
  id: string;
  name: string;
  role: Role;
  phone: string;
  vehicle?: string;
  /** Repartidores: el administrador (jefe de grupo) al que pertenecen */
  adminId?: string | null;
}

/** Portal público de un jefe de grupo: https://…/{slug} */
export interface Portal {
  slug: string;
  name: string;
  /** WhatsApp del jefe de grupo, para que el cliente pueda escribirle */
  phone: string;
}

/** Repartidor visto por su administrador */
export interface GroupDriver {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  active: boolean;
  createdAt: number;
  lastPosition: (LatLng & { at: number }) | null;
  trips: number;
  rating: number;
  earnings: number;
  activeOrderId: string | null;
}

export interface Driver extends LatLng {
  id: string;
  name: string;
  vehicle: string;
  rating: number;
  trips: number;
  online: boolean;
  busy: boolean;
  lastSeen: number;
  isBot: boolean;
  avatarColor: string;
}

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'delivering'
  | 'delivered'
  | 'rejected'
  | 'cancelled';

export type OrderCategory =
  | 'food'
  | 'pharmacy'
  | 'grocery'
  | 'package'
  | 'other';

export type PaymentMethod = 'cash' | 'transfer';

export interface Order {
  id: string;
  code: string;
  /** Cuenta del cliente (solo pedidos antiguos); los pedidos del portal no tienen cuenta */
  clientId: string | null;
  clientName: string;
  /** Teléfono que dejó el cliente en el portal */
  customerPhone: string | null;
  /** null mientras el jefe de grupo no lo asigna */
  driverId: string | null;
  driverName: string | null;
  driverVehicle: string | null;
  driverIsBot: boolean;
  /** Administrador del grupo del repartidor (null en pedidos a repartidores simulados) */
  adminId: string | null;
  category: OrderCategory;
  description: string;
  pickup: Place | null;
  dropoff: Place;
  budget: number | null;
  fee: number;
  payment: PaymentMethod;
  status: OrderStatus;
  history: { status: OrderStatus; at: number }[];
  /** Tramo actual que recorre el repartidor (lo escribe el lado del repartidor). */
  route: LatLng[] | null;
  rating: number | null;
  createdAt: number;
  updatedAt: number;
}

/** Lo que llena el cliente en el portal */
export interface GuestOrderInput {
  name: string;
  phone: string;
  pickup: Place;
  dropoff: Place;
  notes: string;
}

/** Lo que ve el cliente de su pedido (sin datos internos) */
export interface PublicOrder {
  code: string;
  status: OrderStatus;
  history: { status: OrderStatus; at: number }[];
  clientName: string;
  pickup: Place | null;
  dropoff: Place;
  notes: string;
  fee: number;
  driverName: string | null;
  driverVehicle: string | null;
  route: LatLng[] | null;
  createdAt: number;
}

export interface TrackingSnapshot {
  order: PublicOrder;
  portal: Portal;
  /** Posición en vivo del repartidor mientras va por el pedido o lo lleva */
  driver: LatLng | null;
}

/** Estadísticas del grupo para el jefe */
export interface GroupStats {
  days: {
    day: string;
    total: number;
    delivered: number;
    cancelled: number;
    earnings: number;
  }[];
  drivers: {
    id: string;
    name: string;
    delivered: number;
    earnings: number;
    avgDeliveryMin: number | null;
    avgTakeSec: number | null;
  }[];
}

export interface ChatMessage {
  id: string;
  orderId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
}
