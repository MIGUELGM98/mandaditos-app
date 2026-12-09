/**
 * Crea un administrador (jefe de grupo). Solo el dueño lo corre:
 *
 *   npm --prefix server run create-admin -- --name "Juan Pérez" --phone 6641234567 \
 *     [--password secreta123] [--slug encorto] [--portal "Encorto Mandados"]
 *
 * --slug es su link para clientes (https://…/encorto); si no lo das se hace
 * con el nombre. --portal es el nombre que ven los clientes en ese link.
 * Si no das contraseña, se genera una y se muestra una sola vez.
 */
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { AuthError, createUser } from './auth.ts';
import { migrate, pool } from './db.ts';
import { freeSlugFrom, slugProblem, slugTaken } from './portal.ts';

const { values } = parseArgs({
  options: {
    name: { type: 'string' },
    phone: { type: 'string' },
    password: { type: 'string' },
    slug: { type: 'string' },
    portal: { type: 'string' },
  },
});

if (!values.name || !values.phone) {
  console.error(
    'Uso: npm --prefix server run create-admin -- --name "Nombre" --phone 6641234567 [--password ...]'
  );
  process.exit(1);
}
const password = values.password ?? randomBytes(6).toString('base64url');
if (password.length < 8) {
  console.error('La contraseña debe tener al menos 8 caracteres');
  process.exit(1);
}

try {
  await migrate();
  const slug = values.slug?.toLowerCase();
  if (slug) {
    const problem = slugProblem(slug);
    if (problem || (await slugTaken(slug))) {
      throw new AuthError(
        problem ?? `El link "${slug}" ya es de otro jefe de grupo`
      );
    }
  }
  const admin = await createUser({
    name: values.name,
    phone: values.phone,
    password,
    role: 'admin',
  });
  const finalSlug = slug ?? (await freeSlugFrom(values.portal ?? values.name));
  await pool.query(
    'update users set slug = $2, portal_name = $3 where id = $1',
    [admin.id, finalSlug, values.portal?.trim() || null]
  );
  console.log(`Administrador creado ✔  ${admin.name} · tel ${admin.phone}`);
  console.log(`Link para sus clientes: /${finalSlug}`);
  if (!values.password) {
    console.log(
      `Contraseña generada: ${password}   (guárdala, no se vuelve a mostrar)`
    );
  }
} catch (e) {
  console.error(e instanceof AuthError ? e.message : e);
  process.exitCode = 1;
} finally {
  await pool.end();
}
