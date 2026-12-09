# Mandaditos 🛵

Prototipo web (simula una app móvil) para pedir mandados y entregas a repartidores en moto cercanos.

Stack igual a Nooku Healthy Homes: Vue 3 + Vite 5 + TypeScript + Tailwind 3 + Pinia (persistido) +
vue-router + reka-ui + vee-validate/zod + oxlint/oxfmt. Mapa con Leaflet + OpenStreetMap,
rutas por calle con OSRM y direcciones con Nominatim.

## Correr en tu compu

```bash
npm install                 # instala también server/
# server/.env  ->  DATABASE_URL=<DATABASE_PUBLIC_URL de Railway>
npm run dev:all             # app en http://localhost:4530 + servidor en :4531
```

Configura tu ciudad en `.env` (`VITE_CITY_NAME`, `VITE_CITY_LAT`, `VITE_CITY_LNG`). Si el navegador da permiso de
ubicación, se usa tu ubicación real. `VITE_BOT_COUNT=0` apaga los repartidores simulados.

Probar la conexión a la base: `npm --prefix server run db:check` (crea las tablas si no existen).

## Probar el flujo en tiempo real

1. Navegador/celular 1 → entra como **cliente**.
2. Navegador/celular 2 → entra como **repartidor** (aparece en el mapa del cliente marcado **EN VIVO**).
3. El cliente elige al repartidor → llena el mandado → _Enviar solicitud_.
4. El repartidor recibe la solicitud → _Aceptar_ → _Ya tengo el pedido_ → _Marcar como entregado_.
5. El cliente sigue la moto en el mapa, chatea y califica al final.

Los repartidores simulados aceptan (o a veces rechazan), recorren calles reales y contestan el chat; corren en el
navegador del cliente y sus pedidos también se guardan en la base.

## Servidor (`server/`)

Express + Socket.IO + PostgreSQL. Crea las tablas al arrancar (`users`, `orders`, `messages`, `driver_positions`).

- `POST /api/session` crea el usuario y regresa un token; el socket se autentica con ese token.
- Cada usuario solo recibe sus pedidos y mensajes; la lista de repartidores en vivo se manda a todos cada segundo.
- El servidor valida los cambios de estado (quién puede aceptar, cancelar, entregar o calificar).
- En producción el mismo servidor entrega la app compilada (`dist/`): un solo servicio en Railway.

## Subir a Railway

En el mismo proyecto donde está Postgres: _New → GitHub Repo_ con este repositorio. `railway.json` ya define el build
(`npm run build-only`) y el arranque (`npm start`). En las variables del servicio agrega
`DATABASE_URL = ${{Postgres.DATABASE_URL}}` (red privada) y, si quieres, `VITE_CITY_NAME/LAT/LNG` y `VITE_BOT_COUNT`.
Luego _Settings → Networking → Generate Domain_ para tener la URL pública.

## Estructura

| Carpeta                           | Qué hay                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `src/services/backend.service.ts` | Cliente del servidor (Socket.IO): guarda en memoria lo que le toca ver al usuario y aplica cambios optimistas.           |
| `server/src/`                     | `index.ts` (HTTP + sockets), `orders.ts` (validación y reglas), `drivers.ts` (repartidores en vivo), `auth.ts`, `db.ts`. |
| `src/services/routing.service.ts` | Rutas por calle (OSRM) con respaldo en línea recta.                                                                      |
| `src/services/geocode.service.ts` | Coordenadas → dirección (Nominatim).                                                                                     |
| `src/simulation/`                 | Repartidores simulados (`bot-engine.ts`) y movimiento sobre una ruta (`path-mover.ts`).                                  |
| `src/store/`                      | `session` (por pestaña), `realtime` (datos compartidos), `driver` (modo repartidor).                                     |
| `src/views/`                      | Bienvenida, inicio cliente, nuevo pedido, inicio repartidor, seguimiento, chat, lista de pedidos.                        |
| `src/components/map/MapView.vue`  | Mapa Leaflet reutilizable (repartidores, ruta, puntos de recogida/entrega).                                              |

## Límites del prototipo / siguientes pasos

- Registro ligero (nombre + rol, token por sesión): sin contraseñas, verificación de teléfono ni pagos en línea.
- Los servidores públicos de OSM/OSRM/Nominatim son para demo; en producción usar un proveedor con plan
  (Mapbox, MapTiler, Google, o OSRM propio).
- Ideas: notificaciones push, foto del ticket en el chat, varios pedidos por repartidor, panel de administración.
