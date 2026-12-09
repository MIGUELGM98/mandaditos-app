/**
 * Cambia el link y/o el nombre del portal de un jefe de grupo que ya existe:
 *
 *   npm --prefix server run set-portal -- --phone 6641234567 --slug encorto [--portal "Encorto Mandados"]
 *
 * Sin --slug ni --portal solo muestra cómo está.
 */
import { parseArgs } from 'node:util';
import { normalizePhone } from './auth.ts';
import { migrate, pool } from './db.ts';
import { ensureAdminSlugs, slugProblem, slugTaken } from './portal.ts';

const { values } = parseArgs({
  options: {
    phone: { type: 'string' },
    slug: { type: 'string' },
    portal: { type: 'string' },
  },
});

const phone = normalizePhone(values.phone ?? '');
if (!phone) {
  console.error(
    'Uso: npm --prefix server run set-portal -- --phone 6641234567 [--slug encorto] [--portal "Nombre"]'
  );
  process.exit(1);
}

try {
  await migrate();
  await ensureAdminSlugs();
  const { rows } = await pool.query(
    "select * from users where phone = $1 and role = 'admin'",
    [phone]
  );
  const admin = rows[0];
  if (!admin) {
    throw new Error('No hay un jefe de grupo con ese teléfono');
  }
  const slug = values.slug?.toLowerCase();
  if (slug && slug !== admin.slug) {
    const problem = slugProblem(slug);
    if (problem) {
      throw new Error(problem);
    }
    if (await slugTaken(slug, admin.id)) {
      throw new Error(`El link "${slug}" ya es de otro jefe de grupo`);
    }
  }
  const { rows: updated } = await pool.query(
    `update users set slug = coalesce($2, slug), portal_name = coalesce($3, portal_name)
     where id = $1 returning *`,
    [admin.id, slug ?? null, values.portal?.trim() || null]
  );
  const u = updated[0];
  console.log(`${u.name} · tel ${u.phone}`);
  console.log(`  Link para clientes: /${u.slug}`);
  console.log(`  Nombre del portal:  ${u.portal_name ?? u.name}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await pool.end();
}
