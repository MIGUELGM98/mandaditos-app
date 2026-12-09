import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import type { Role, UserSession } from '../../src/types/index.ts';
import { pool } from './db.ts';

const scryptAsync = promisify(scrypt) as (
  pw: string,
  salt: string,
  len: number
) => Promise<Buffer>;

export class AuthError extends Error {}

// ---------- Contraseñas ----------
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt$${salt}$${hash.toString('hex')}`;
}

async function verifyPassword(
  password: string,
  stored: string | null
): Promise<boolean> {
  // Siempre calcular un hash (aunque no exista el usuario) para no revelar teléfonos por tiempo de respuesta
  const [, salt, hex] = (stored ?? 'scrypt$00$00').split('$');
  const hash = await scryptAsync(password, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  return (
    !!stored &&
    expected.length === hash.length &&
    timingSafeEqual(expected, hash)
  );
}

/** Acepta 10 dígitos o con lada +52 / 521; regresa 10 dígitos o null */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('521')) {
    d = d.slice(3);
  } else if (d.length === 12 && d.startsWith('52')) {
    d = d.slice(2);
  }
  return /^\d{10}$/.test(d) ? d : null;
}

// ---------- Usuarios ----------
export const rowToUser = (r: any): UserSession => ({
  id: r.id,
  name: r.name,
  role: r.role,
  phone: r.phone,
  vehicle: r.vehicle ?? undefined,
  adminId: r.admin_id ?? null,
});

export async function createUser(input: {
  name: string;
  phone: string;
  password: string;
  role: Role;
  vehicle?: string;
  adminId?: string | null;
}): Promise<UserSession> {
  const phone = normalizePhone(input.phone);
  if (!phone) {
    throw new AuthError('El teléfono debe tener 10 dígitos');
  }
  const exists = await pool.query('select 1 from users where phone = $1', [
    phone,
  ]);
  if (exists.rows.length) {
    throw new AuthError('Ese teléfono ya tiene una cuenta');
  }
  const { rows } = await pool.query(
    `insert into users (id, name, role, phone, password_hash, vehicle, admin_id, active, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, true, $8) returning *`,
    [
      `${input.role}-${randomUUID().slice(0, 12)}`,
      input.name.trim(),
      input.role,
      phone,
      await hashPassword(input.password),
      input.role === 'driver' ? input.vehicle?.trim() || 'Moto' : null,
      input.adminId ?? null,
      Date.now(),
    ]
  );
  return rowToUser(rows[0]);
}

export async function checkCredentials(
  rawPhone: string,
  password: string
): Promise<UserSession> {
  const phone = normalizePhone(rawPhone);
  const { rows } = phone
    ? await pool.query('select * from users where phone = $1', [phone])
    : { rows: [] as any[] };
  const row = rows[0];
  const ok = await verifyPassword(password, row?.password_hash ?? null);
  if (!row || !ok) {
    throw new AuthError('Teléfono o contraseña incorrectos');
  }
  if (row.role === 'client') {
    throw new AuthError(
      'Las cuentas de cliente ya no se usan: pide tus mandados desde el link de tu servicio'
    );
  }
  if (!row.active) {
    throw new AuthError(
      'Tu cuenta está desactivada. Habla con tu administrador'
    );
  }
  return rowToUser(row);
}

// ---------- Sesiones ----------
export const tokenHash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  await pool.query(
    'insert into sessions (token_hash, user_id, created_at, last_used_at) values ($1, $2, $3, $3)',
    [tokenHash(token), userId, now]
  );
  return token;
}

export async function userByToken(token: unknown): Promise<UserSession | null> {
  if (typeof token !== 'string' || token.length !== 64) {
    return null;
  }
  const { rows } = await pool.query(
    `update sessions s set last_used_at = $2 from users u
     where s.token_hash = $1 and u.id = s.user_id and u.active and u.role <> 'client'
     returning u.*`,
    [tokenHash(token), Date.now()]
  );
  return rows[0] ? rowToUser(rows[0]) : null;
}

export async function deleteSession(token: string) {
  await pool.query('delete from sessions where token_hash = $1', [
    tokenHash(token),
  ]);
}

export async function deleteUserSessions(userId: string) {
  await pool.query('delete from sessions where user_id = $1', [userId]);
}

// ---------- Límite de intentos (en memoria) ----------
const attempts = new Map<string, { count: number; resetAt: number }>();

/** true si todavía puede intentar; cuenta el intento */
export function allowAttempt(
  key: string,
  max: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  a.count++;
  return a.count <= max;
}

export function clearAttempts(key: string) {
  attempts.delete(key);
}
