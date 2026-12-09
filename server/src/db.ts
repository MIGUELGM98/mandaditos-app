import pg from 'pg';

// bigint (ms) y numeric llegan como string: convertirlos a number
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    'Falta DATABASE_URL (en server/.env o en las variables de Railway)'
  );
}

const host = new URL(url).hostname;
/** Red privada de Railway o base local: sin SSL */
const noSsl =
  host.endsWith('.railway.internal') ||
  host === 'localhost' ||
  host === '127.0.0.1';

export const pool = new pg.Pool({
  connectionString: url,
  // Dentro de Railway no hace falta SSL; por el proxy público sí (certificado autofirmado)
  ssl: noSsl ? false : { rejectUnauthorized: false },
  max: 10,
});

/** Crea las tablas si no existen (idempotente, corre en cada arranque) */
export async function migrate() {
  await pool.query(`
    create table if not exists users (
      id          text primary key,
      name        text not null,
      role        text not null check (role in ('client', 'driver')),
      vehicle     text,
      token_hash  text not null,
      created_at  bigint not null
    );

    create table if not exists driver_positions (
      driver_id   text primary key references users(id) on delete cascade,
      lat         double precision not null,
      lng         double precision not null,
      updated_at  bigint not null
    );

    create table if not exists orders (
      id              text primary key,
      code            text not null,
      client_id       text not null references users(id),
      client_name     text not null,
      driver_id       text not null,
      driver_name     text not null,
      driver_vehicle  text not null,
      driver_is_bot   boolean not null default false,
      category        text not null,
      description     text not null,
      pickup          jsonb,
      dropoff         jsonb not null,
      budget          numeric,
      fee             numeric not null,
      payment         text not null,
      status          text not null,
      history         jsonb not null,
      route           jsonb,
      rating          smallint,
      created_at      bigint not null,
      updated_at      bigint not null
    );
    create index if not exists orders_client_idx on orders (client_id, created_at desc);
    create index if not exists orders_driver_idx on orders (driver_id, created_at desc);

    create table if not exists messages (
      id          text primary key,
      order_id    text not null references orders(id) on delete cascade,
      sender_id   text not null,
      sender_name text not null,
      text        text not null,
      created_at  bigint not null
    );
    create index if not exists messages_order_idx on messages (order_id, created_at);
  `);
}
