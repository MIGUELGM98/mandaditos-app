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

## Roles y cuentas

Todos entran con **teléfono (10 dígitos) y contraseña**.

| Rol                       | Cómo obtiene su cuenta                         | Qué puede hacer                                                                                                                                                                                                          |
| ------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Cliente**               | Se registra solo en "Crear cuenta"             | Buscar repartidores cercanos, pedir, seguir su pedido, chatear, calificar                                                                                                                                                |
| **Repartidor**            | Se la crea su **jefe de grupo** desde el panel | Recibir solicitudes, aceptar/rechazar, avanzar la entrega, chatear                                                                                                                                                       |
| **Jefe de grupo (admin)** | Se crea con un comando (solo el dueño)         | Ver a sus repartidores en el mapa en vivo, darlos de alta, editarlos, cambiar su contraseña, desactivarlos; ver los pedidos de su grupo, reasignarlos, cancelarlos o marcarlos entregados; leer los chats (sin escribir) |

Cada jefe solo ve **su** grupo. El servidor valida todos los permisos (no basta con ocultar botones).

### Crear un jefe de grupo

```bash
# server/.env debe apuntar a la base (DATABASE_PUBLIC_URL de Railway para la de producción)
npm --prefix server run create-admin -- --name "Juan Pérez" --phone 6641234567
# Sin --password genera una y la muestra una sola vez. Con --password elige una (mín. 8 caracteres).
```

## Probar el flujo en tiempo real

1. Crea un jefe de grupo con el comando de arriba y entra con él: **+ Agregar** repartidor.
2. En otro navegador entra con el teléfono y contraseña del repartidor.
3. En otro navegador crea una cuenta de cliente y pídele al repartidor marcado **EN VIVO**.
4. El repartidor acepta (o rechaza: el jefe puede reasignarlo a otro de su grupo).

Los repartidores simulados (bots) siguen disponibles para demos; `VITE_BOT_COUNT=0` los apaga.

## Servidor (`server/`)

Express + Socket.IO + PostgreSQL. Crea y actualiza las tablas al arrancar (`users`, `sessions`, `orders`, `messages`, `driver_positions`).

- `POST /api/auth/register` (solo clientes), `POST /api/auth/login`, `POST /api/auth/logout`: contraseñas con scrypt,
  sesiones con token (tabla `sessions`), límite de intentos de inicio de sesión.
- `/api/admin/drivers` (GET, POST, PATCH): el jefe maneja a los repartidores de su grupo.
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

- Sin verificación del teléfono por SMS ni recuperación de contraseña por el propio usuario (la cambia su jefe; los clientes aún no pueden).
- Sin pagos en línea.
- Los servidores públicos de OSM/OSRM/Nominatim son para demo; en producción usar un proveedor con plan
  (Mapbox, MapTiler, Google, o OSRM propio).
- Ideas: notificaciones push, foto del ticket en el chat, varios pedidos por repartidor, panel de administración.
