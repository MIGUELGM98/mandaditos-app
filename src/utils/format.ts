import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/es';
import { appConfig } from '@/config/app.config';

dayjs.extend(relativeTime);
dayjs.locale('es');

const money = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: appConfig.currency,
  maximumFractionDigits: 0,
});

export const formatMoney = (n: number) => money.format(n);
export const formatTime = (ts: number) => dayjs(ts).format('h:mm a');
export const timeAgo = (ts: number) => dayjs(ts).fromNow();
export const isToday = (ts: number) => dayjs(ts).isSame(dayjs(), 'day');

export function uid(): string {
  return (
    Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
  );
}

export function orderCode(): string {
  return `MD-${Math.floor(1000 + Math.random() * 9000)}`;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

const AVATAR_COLORS = [
  '#F97316',
  '#10B981',
  '#3B82F6',
  '#A855F7',
  '#EF4444',
  '#14B8A6',
  '#EAB308',
  '#EC4899',
];

export function colorFor(id: string): string {
  let h = 0;
  for (const c of id) {
    h = (h * 31 + c.charCodeAt(0)) >>> 0;
  }
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 6641234567 -> 664 123 4567 */
export function formatPhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.length === 10
    ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`
    : phone;
}

/** Contraseña fácil de dictar: 3 letras + 5 números, sin caracteres confusos */
export function friendlyPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const pick = (chars: string) =>
    chars[Math.floor(Math.random() * chars.length)];
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += pick(letters);
  }
  for (let i = 0; i < 5; i++) {
    out += pick('23456789');
  }
  return out;
}
