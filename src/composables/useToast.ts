import { ref } from 'vue';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  icon?: string;
  to?: string;
}

const toasts = ref<Toast[]>([]);
let seq = 0;

export function useToast() {
  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }

  function toast(t: Omit<Toast, 'id'>, durationMs = 4500) {
    const id = ++seq;
    toasts.value = [...toasts.value.slice(-2), { ...t, id }];
    window.setTimeout(() => dismiss(id), durationMs);
  }

  /** Cierra los avisos que llevan a una pantalla (p. ej. al abrir ese chat) */
  function dismissTo(to: string) {
    toasts.value = toasts.value.filter((t) => t.to !== to);
  }

  return { toasts, toast, dismiss, dismissTo };
}
