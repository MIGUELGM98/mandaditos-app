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
  clientId: string;
  clientName: string;
  driverId: string;
  driverName: string;
  driverVehicle: string;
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

export type NewOrderInput = Pick<
  Order,
  | 'clientId'
  | 'clientName'
  | 'driverId'
  | 'driverName'
  | 'driverVehicle'
  | 'driverIsBot'
  | 'category'
  | 'description'
  | 'pickup'
  | 'dropoff'
  | 'budget'
  | 'fee'
  | 'payment'
>;

export interface ChatMessage {
  id: string;
  orderId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
}
