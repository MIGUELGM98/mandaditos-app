import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type { Role, UserSession } from '../../src/types/index.ts';
import { pool } from './db.ts';

const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/** Registro ligero: nombre + rol. Devuelve un token que identifica esta sesión */
export async function createUser(name: string, role: Role, vehicle?: string) {
  const user: UserSession = {
    id: `${role}-${randomUUID().slice(0, 12)}`,
    name,
    role,
    vehicle: role === 'driver' ? vehicle || 'Moto' : undefined,
  };
  const token = randomBytes(32).toString('hex');
  await pool.query(
    'insert into users (id, name, role, vehicle, token_hash, created_at) values ($1, $2, $3, $4, $5, $6)',
    [
      user.id,
      user.name,
      user.role,
      user.vehicle ?? null,
      hash(token),
      Date.now(),
    ]
  );
  return { user, token };
}

export async function verifyToken(
  userId: unknown,
  token: unknown
): Promise<UserSession | null> {
  if (typeof userId !== 'string' || typeof token !== 'string') {
    return null;
  }
  const { rows } = await pool.query('select * from users where id = $1', [
    userId,
  ]);
  const row = rows[0];
  if (!row) {
    return null;
  }
  const a = Buffer.from(row.token_hash, 'hex');
  const b = Buffer.from(hash(token), 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    vehicle: row.vehicle ?? undefined,
  };
}
