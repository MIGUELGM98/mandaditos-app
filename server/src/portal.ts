import type { Portal } from '../../src/types/index.ts';
import { pool } from './db.ts';

/** Rutas de la app que no pueden ser el link de un jefe de grupo */
const RESERVED = new Set([
  'admin',
  'api',
  'assets',
  'client',
  'driver',
  'login',
  'orders',
  'socket.io',
]);

/** "Encorto Mandados" -> "encorto-mandados" */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/** null si sirve; si no, el motivo */
export function slugProblem(slug: string): string | null {
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) {
    return 'El link debe tener de 3 a 40 letras minúsculas, números o guiones (sin acentos ni espacios)';
  }
  if (RESERVED.has(slug)) {
    return `"${slug}" está reservado por la app, elige otro`;
  }
  return null;
}

export async function slugTaken(slug: string, exceptUserId?: string) {
  const { rows } = await pool.query(
    'select 1 from users where slug = $1 and id <> $2',
    [slug, exceptUserId ?? '']
  );
  return rows.length > 0;
}

/** Un slug libre a partir de un nombre: encorto, encorto-2, encorto-3… */
export async function freeSlugFrom(name: string, exceptUserId?: string) {
  let base = slugify(name);
  if (base.length < 3 || RESERVED.has(base)) {
    base = `grupo-${base || 'mandados'}`.slice(0, 36);
  }
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (!(await slugTaken(candidate, exceptUserId))) {
      return candidate;
    }
  }
}

/** Todo jefe de grupo necesita un link: a los que no tienen se les genera de su nombre */
export async function ensureAdminSlugs() {
  const { rows } = await pool.query(
    "select id, name from users where role = 'admin' and slug is null"
  );
  for (const r of rows) {
    await pool.query('update users set slug = $2 where id = $1', [
      r.id,
      await freeSlugFrom(r.name, r.id),
    ]);
  }
}

export const rowToPortal = (r: any): Portal => ({
  slug: r.slug,
  name: r.portal_name || r.name,
  phone: r.phone,
});

/** Portal activo por su link; también trae el id del jefe de grupo */
export async function portalBySlug(slug: string) {
  const { rows } = await pool.query(
    "select * from users where slug = $1 and role = 'admin' and active",
    [slug.toLowerCase()]
  );
  return rows[0]
    ? { adminId: rows[0].id as string, portal: rowToPortal(rows[0]) }
    : null;
}

export async function portalOfAdmin(adminId: string): Promise<Portal | null> {
  const { rows } = await pool.query('select * from users where id = $1', [
    adminId,
  ]);
  return rows[0]?.slug ? rowToPortal(rows[0]) : null;
}
