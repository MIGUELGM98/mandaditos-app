# Mandaditos 🛵

Prototipo web para servicios de mandados en moto. Cada **jefe de grupo** tiene su propio link
(`https://…/encorto`, `https://…/chuly`) que manda a sus clientes por WhatsApp. El cliente pide **sin cuenta**
desde ese link y sigue su pedido en tiempo real. El pedido se ofrece **primero a los repartidores del grupo que
están a menos de 3 km de donde se recoge** y, si en 45 s nadie lo toma, **a todo el grupo**: el primero que lo
acepta se lo queda y llega con navegación paso a paso. El jefe ve todo, puede asignar a mano y tiene estadísticas.
(Radio y tiempo: `src/utils/dispatch.ts`.)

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
ubicación, se usa tu ubicación real.

Probar la conexión a la base: `npm --prefix server run db:check` (crea las tablas si no existen).

## Roles y cuentas

El equipo (jefes de grupo y repartidores) entra con **teléfono (10 dígitos) y contraseña**. Los clientes no tienen cuenta.

| Rol                       | Cómo obtiene su cuenta                         | Qué puede hacer                                                                                                                                                                                                            |
| ------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cliente**               | No tiene: usa el link de su servicio           | Pedir (nombre, teléfono, dónde recoger, a dónde llevar, nota), ver su pedido en el mapa en vivo, cancelarlo mientras no tenga repartidor y marcarlo como recibido. Para pedir otro, primero marca el actual como recibido. |
| **Repartidor**            | Se la crea su **jefe de grupo** desde el panel | Recibir los pedidos que le asignan, aceptar/rechazar, navegar paso a paso (ruta más corta, voz, recálculo si se sale), abrir la ruta en Google Maps o Waze, llamar o escribir al cliente                                   |
| **Jefe de grupo (admin)** | Se crea con un comando (solo el dueño)         | Compartir su link, recibir los pedidos y **asignarlos**, ver a sus repartidores en el mapa en vivo, darlos de alta, editarlos, desactivarlos; reasignar, cancelar o marcar entregados                                      |

Cada jefe solo ve **su** grupo. El servidor valida todos los permisos (no basta con ocultar botones).

### Crear un jefe de grupo

```bash
# server/.env debe apuntar a la base (DATABASE_PUBLIC_URL de Railway para la de producción)
npm --prefix server run create-admin -- --name "Juan Pérez" --phone 6641234567 --slug encorto --portal "Encorto"
# Sin --password genera una y la muestra una sola vez. Con --password elige una (mín. 8 caracteres).
# --slug es su link (/encorto); --portal, el nombre que ven sus clientes.
```

### Cambiar el link de un jefe de grupo

```bash
npm --prefix server run set-portal -- --phone 6641234567 --slug encorto --portal "Encorto"
# Sin --slug ni --portal solo muestra cómo está. A los jefes sin link se les genera uno con su nombre.
```

## Probar el flujo en tiempo real

1. Crea un jefe de grupo con el comando de arriba y entra con él: **+ Agregar** repartidor.
2. En otra pestaña entra con el teléfono y contraseña del repartidor.
3. En otra pestaña (o en tu celular) abre el link del jefe (`/encorto`) y haz un pedido.
4. A los repartidores cercanos les aparece en **Pedidos disponibles** (a los 45 s, a todos). El primero que toca
   **Tomar pedido** se lo queda y entra a la navegación. El jefe lo ve en **Buscando repartidor** y también puede
   asignarlo a mano. En modo **Demo** la moto avanza sola; en **GPS** usa la ubicación real del teléfono.
5. El jefe ve entregas por día y por repartidor en **Estadísticas**.
6. El cliente ve la moto moverse en su link y, al recibir, toca **Ya recibí mi pedido**.

## Servidor (`server/`)

Express + Socket.IO + PostgreSQL. Crea y actualiza las tablas al arrancar (`users`, `sessions`, `orders`, `messages`, `driver_positions`).

- `POST /api/auth/login`, `POST /api/auth/logout`: contraseñas con scrypt, sesiones con token (tabla `sessions`),
  límite de intentos. Las cuentas de cliente antiguas ya no pueden entrar.
- Portal público (sin sesión): `GET /api/public/portals/:slug`, `POST /api/public/portals/:slug/orders` (con límite
  por IP), `GET /api/public/track/:token` y `POST /api/public/track/:token/(cancel|received)`. Cada pedido tiene un
  token secreto que solo conoce el teléfono que lo hizo.
- `/api/admin/drivers` (GET, POST, PATCH): el jefe maneja a los repartidores de su grupo.
- Cada usuario solo recibe sus pedidos y mensajes; la lista de repartidores en vivo se manda a todos cada segundo.
- El servidor valida los cambios de estado (quién puede aceptar, cancelar, entregar o calificar).
- En producción el mismo servidor entrega la app compilada (`dist/`): un solo servicio en Railway.

## Subir a Railway

En el mismo proyecto donde está Postgres: _New → GitHub Repo_ con este repositorio. `railway.json` ya define el build
(`npm run build-only`) y el arranque (`npm start`). En las variables del servicio agrega
`DATABASE_URL = ${{Postgres.DATABASE_URL}}` (red privada) y, si quieres, `VITE_CITY_NAME/LAT/LNG`.
Luego _Settings → Networking → Generate Domain_ para tener la URL pública.

## Estructura

| Carpeta                           | Qué hay                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `src/services/backend.service.ts` | Cliente del servidor (Socket.IO): guarda en memoria lo que le toca ver al usuario y aplica cambios optimistas.           |
| `server/src/`                     | `index.ts` (HTTP + sockets), `orders.ts` (validación y reglas), `drivers.ts` (repartidores en vivo), `auth.ts`, `db.ts`. |
| `src/services/navigation.ts`      | Navegación: ruta más corta (OSRM) con instrucciones en español, progreso y respaldo en línea recta.                      |
| `src/services/geocode.service.ts` | Buscar direcciones en la ciudad y coordenadas → dirección (Nominatim).                                                   |
| `src/simulation/path-mover.ts`    | Modo demo: mueve la moto sobre la ruta.                                                                                  |
| `src/store/`                      | `session` (por pestaña), `realtime` (datos compartidos), `driver` (modo repartidor).                                     |
| `src/views/`                      | Entrada del equipo, portal del cliente (`portal/`), repartidor (inicio y navegación), jefe de grupo, pedidos.            |
| `src/components/map/MapView.vue`  | Mapa Leaflet reutilizable (repartidores, ruta, puntos de recogida/entrega).                                              |

## Límites del prototipo / siguientes pasos

- Sin verificación del teléfono por SMS ni recuperación de contraseña por el propio usuario (la cambia su jefe; los clientes aún no pueden).
- Sin pagos en línea.
- Los servidores públicos de OSM/OSRM/Nominatim son para demo; en producción usar un proveedor con plan
  (Mapbox, MapTiler, Google, o OSRM propio).
- Ideas: que los repartidores tomen solos los pedidos sin asignar, notificaciones push, varios pedidos por repartidor.
