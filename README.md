# FINO · Pedí y retirá

Sistema de pedidos take away para FINO: web del cliente, app del local (tablet) y API.

| Carpeta | Qué es | Puerto en desarrollo |
|---|---|---|
| `apps/web` | Web del cliente (React) | http://localhost:5173 |
| `apps/local` | App del local, PWA para la tablet (React) | http://localhost:5174 |
| `server` | API Express + PostgreSQL + Socket.io | http://localhost:4000 |
| `packages/shared` | Estados, precios y validaciones compartidas | |

## Correrlo en tu computadora

Necesitás **Node.js 22** (https://nodejs.org) y **Docker Desktop** (https://www.docker.com/products/docker-desktop) abierto.

```bash
git clone https://github.com/FabriLasas/di-grupo2.git
cd di-grupo2
git checkout produccion
```

Copiá el archivo de configuración (en Windows: `copy .env.example .env`; en Mac/Linux: `cp .env.example .env`). Después:

```bash
npm install
npm run db:up      # levanta PostgreSQL en Docker
npm run setup      # crea las tablas, carga el menú de FINO y deja el local abierto 24 h para probar
npm run dev        # levanta API, web y app del local
```

- Web del cliente: http://localhost:5173
- App del local: http://localhost:5174, usuario `staff@fino.test`, clave `fino1234`. Con `admin@fino.test` (misma clave) aparece además la pestaña **Administración**: menú, horario, personal y ventas (cierre de caja, lo más vendido y exportar a Excel).
- La app del local no imprime: el pedido se acepta en la app y se comanda en Maxirest, que imprime las comandas. Los botones "Reimprimir ticket" e "Imprimir cierre" están ocultos; se muestran compilando la app del local con `VITE_IMPRESION=1`.
- Al compartir el link de la web (WhatsApp, Instagram) se ve la imagen `apps/web/public/compartir.png` con el título y la descripción. Esas apps necesitan la dirección completa: al compilar la web, `WEB_URL` tiene que ser el dominio real.

### Ingresar con Google (opcional)

1. En https://console.cloud.google.com/apis/credentials creá un **ID de cliente de OAuth** de tipo **Aplicación web** (si te lo pide, configurá antes la pantalla de consentimiento como "Externa").
2. En **Orígenes autorizados de JavaScript** agregá `http://localhost:5173` y `http://localhost` (y en producción, el dominio de la web).
3. Copiá el Client ID (termina en `.apps.googleusercontent.com`) en `GOOGLE_CLIENT_ID` del `.env` y reiniciá `npm run dev`.

Sin esa variable el botón no aparece. Las cuentas nuevas de Google piden el teléfono antes del primer pedido; si el email ya tenía cuenta con clave, la cuenta pasa a entrar sólo con Google (se borra la clave y se cierran sus sesiones; ver `docs/SEGURIDAD.md`). El personal del local sigue entrando con email y contraseña.

Para ver el tiempo real, abrí las dos en ventanas distintas, hacé un pedido en la web eligiendo **"Pagar al retirar"** y aceptalo en la app del local. Sin credenciales de Mercado Pago el pago online es simulado.

## Tests

```bash
docker compose exec db createdb -U fino fino_test
npm test
```

## Documentación

- Seguridad, cookies y datos personales: `docs/SEGURIDAD.md` (leerlo antes de publicar)
- Diseño aprobado: `docs/design/propuestas-fino.html` (web, propuesta A) y `docs/design/detalle-pedido.html` (app del local)
