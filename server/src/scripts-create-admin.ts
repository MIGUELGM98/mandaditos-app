/**
 * Crea un administrador (jefe de grupo). Solo el dueño lo corre:
 *
 *   npm --prefix server run create-admin -- --name "Juan Pérez" --phone 6641234567 [--password secreta123]
 *
 * Si no das contraseña, se genera una y se muestra una sola vez.
 */
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { AuthError, createUser } from './auth.ts';
import { migrate, pool } from './db.ts';

const { values } = parseArgs({
  options: {
    name: { type: 'string' },
    phone: { type: 'string' },
    password: { type: 'string' },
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
  const admin = await createUser({
    name: values.name,
    phone: values.phone,
    password,
    role: 'admin',
  });
  console.log(`Administrador creado ✔  ${admin.name} · tel ${admin.phone}`);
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
