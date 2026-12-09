/**
 * Conexión con el servidor (Express + Socket.IO + Postgres en Railway).
 *
 * Mantiene en memoria lo que le toca ver a este usuario (sus pedidos, sus
 * mensajes y los repartidores en vivo) y avisa a la app cuando cambia.
 * Los cambios se aplican al instante en pantalla ("optimistas") y el
 * servidor confirma o corrige.
 */
import { io, type Socket } from 'socket.io-client';
import { ref } from 'vue';
import type {
  ChatMessage,
  Driver,
  NewOrderInput,
  Order,
  Role,
  UserSession,
} from '@/types';
import { orderCode, uid } from '@/utils/format';

export interface BackendSnapshot {
  drivers: Driver[];
  orders: Order[];
  messages: ChatMessage[];
}

type Listener = (snapshot: BackendSnapshot) => void;
type Ack =
  | { ok: true; order?: Order }
  | { ok: false; error: string; order?: Order | null };

export type ConnectionStatus = 'idle' | 'connecting' | 'online' | 'offline';

const empty = (): BackendSnapshot => ({
  drivers: [],
  orders: [],
  messages: [],
});

/** Registro: crea el usuario en el servidor y regresa su token */
export async function createSession(
  name: string,
  role: Role,
  vehicle?: string
): Promise<{ user: UserSession; token: string }> {
  const res = await fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, role, vehicle }),
  });
  if (!res.ok) {
    throw new Error('No se pudo crear la sesión');
  }
  return res.json();
}

class RealtimeBackend {
  private state: BackendSnapshot = empty();
  private listeners = new Set<Listener>();
  private errorListeners = new Set<(message: string) => void>();
  private socket: Socket | null = null;

  readonly status = ref<ConnectionStatus>('idle');
  /** Se llama si el servidor ya no reconoce la sesión (p. ej. base reiniciada) */
  onUnauthorized: (() => void) | null = null;

  // ---------- conexión ----------
  connect(userId: string, token: string) {
    this.disconnect();
    this.status.value = 'connecting';
    const socket = io({
      auth: { userId, token },
      transports: ['websocket', 'polling'],
    });
    this.socket = socket;

    socket.on('connect', () => (this.status.value = 'online'));
    socket.on('disconnect', () => (this.status.value = 'offline'));
    socket.on('connect_error', (err) => {
      this.status.value = 'offline';
      if (err.message === 'unauthorized') {
        this.disconnect();
        this.onUnauthorized?.();
      }
    });
    socket.on('init', (data: BackendSnapshot) => {
      // Conservar lo optimista que aún no confirma el servidor
      const known = new Set(data.messages.map((m) => m.id));
      this.set({
        drivers: data.drivers,
        orders: data.orders,
        messages: [
          ...data.messages,
          ...this.state.messages.filter((m) => !known.has(m.id)),
        ],
      });
    });
    socket.on('drivers', (drivers: Driver[]) =>
      this.set({ ...this.state, drivers })
    );
    socket.on('order', (order: Order) => this.putOrder(order));
    socket.on('message', (msg: ChatMessage) => this.putMessage(msg));
  }

  disconnect() {
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.status.value = 'idle';
    this.set(empty());
  }

  // ---------- estado local ----------
  private set(next: BackendSnapshot) {
    this.state = next;
    for (const l of this.listeners) {
      l(this.state);
    }
  }

  private putOrder(order: Order) {
    const exists = this.state.orders.some((o) => o.id === order.id);
    this.set({
      ...this.state,
      orders: exists
        ? this.state.orders.map((o) => (o.id === order.id ? order : o))
        : [...this.state.orders, order],
    });
  }

  private dropOrder(id: string) {
    this.set({
      ...this.state,
      orders: this.state.orders.filter((o) => o.id !== id),
    });
  }

  private putMessage(msg: ChatMessage) {
    if (this.state.messages.some((m) => m.id === msg.id)) {
      // Confirmación del servidor de un mensaje optimista: tomar su versión
      this.set({
        ...this.state,
        messages: this.state.messages.map((m) => (m.id === msg.id ? msg : m)),
      });
      return;
    }
    this.set({ ...this.state, messages: [...this.state.messages, msg] });
  }

  private fail(message: string) {
    for (const l of this.errorListeners) {
      l(message);
    }
  }

  private send(
    event: string,
    payload: unknown,
    onFail?: (ack: Ack & { ok: false }) => void
  ) {
    if (!this.socket) {
      this.fail('Sin conexión con el servidor');
      return;
    }
    this.socket
      .timeout(10000)
      .emit(event, payload, (err: Error | null, ack?: Ack) => {
        if (err || !ack) {
          this.fail('El servidor no respondió, intenta de nuevo');
          onFail?.({ ok: false, error: 'timeout' });
        } else if (!ack.ok) {
          this.fail(ack.error);
          onFail?.(ack);
        } else if (ack.order) {
          this.putOrder(ack.order);
        }
      });
  }

  // ---------- interfaz que usa la app ----------
  snapshot(): BackendSnapshot {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  onError(listener: (message: string) => void): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  /** El servidor ya conoce nombre y moto por la sesión: solo se manda posición y estado */
  upsertDriver(driver: Driver) {
    this.socket?.emit('driver:update', {
      lat: driver.lat,
      lng: driver.lng,
      online: driver.online,
    });
  }

  removeDriver(_id: string) {
    this.socket?.emit('driver:offline');
  }

  createOrder(input: NewOrderInput): Order {
    const now = Date.now();
    const order: Order = {
      ...input,
      id: uid(),
      code: orderCode(),
      status: 'pending',
      history: [{ status: 'pending', at: now }],
      route: null,
      rating: null,
      createdAt: now,
      updatedAt: now,
    };
    this.putOrder(order);
    // clientId/clientName los pone el servidor a partir de la sesión
    const payload: Record<string, unknown> = {
      ...input,
      id: order.id,
      code: order.code,
    };
    delete payload.clientId;
    delete payload.clientName;
    this.send('order:create', payload, () => this.dropOrder(order.id));
    return order;
  }

  updateOrder(
    id: string,
    patch: Partial<Pick<Order, 'status' | 'route' | 'rating'>>
  ) {
    const current = this.state.orders.find((o) => o.id === id);
    if (current) {
      const now = Date.now();
      const next: Order = { ...current, ...patch, updatedAt: now };
      if (patch.status && patch.status !== current.status) {
        next.history = [...current.history, { status: patch.status, at: now }];
      }
      this.putOrder(next);
    }
    this.send('order:update', { id, patch }, (ack) => {
      if (ack.order) {
        this.putOrder(ack.order);
      } else if (current) {
        this.putOrder(current);
      }
    });
  }

  sendMessage(
    orderId: string,
    senderId: string,
    senderName: string,
    text: string
  ) {
    const msg: ChatMessage = {
      id: uid(),
      orderId,
      senderId,
      senderName,
      text: text.trim(),
      createdAt: Date.now(),
    };
    this.putMessage(msg);
    this.send(
      'message:send',
      { id: msg.id, orderId, senderId, text: msg.text },
      () =>
        this.set({
          ...this.state,
          messages: this.state.messages.filter((m) => m.id !== msg.id),
        })
    );
  }
}

export const backend = new RealtimeBackend();
