// Prueba rápida de conexión: npm run db:check
import { migrate, pool } from './db.ts';

const { rows } = await pool.query('select version()');
console.log('Conectado ✔', String(rows[0].version).split(',')[0]);
await migrate();
const t = await pool.query(
  "select table_name from information_schema.tables where table_schema = 'public' order by 1"
);
console.log('Tablas:', t.rows.map((r) => r.table_name).join(', '));
await pool.end();
