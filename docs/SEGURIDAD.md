# Seguridad, cookies y datos personales

Qué protege hoy FINO, cómo lo hace y qué falta resolver antes de publicar.

## Contraseñas

- Nunca se guardan en texto: se guarda un **hash bcrypt** (costo 10, con sal propia por usuario). Ni el equipo puede leerlas; sólo se puede comprobar si una clave coincide.
- Si el email no existe, el login compara igual contra un hash falso: tarda lo mismo y no deja adivinar qué emails tienen cuenta por el tiempo de respuesta.
- Después de **10 intentos fallidos en 15 minutos** desde la misma IP, el login responde 429 (`demasiados_intentos`).
- Las cuentas de Google no tienen clave en FINO: Google verifica a la persona y la API valida su firma, emisor, audiencia y que el email esté verificado.

## Confirmar el email y recuperar la clave

- Al registrarse con clave llega un email con un link para **confirmar el email** (vence en 48 h). Mientras tanto la web muestra un aviso con "Reenviar email". Se puede pedir igual: el local contacta por teléfono, y confirmar sirve para probar que la cuenta es de quien dice.
- **¿Olvidaste tu contraseña?** manda un link para elegir una clave nueva (vence en 1 hora). La respuesta es la misma exista o no la cuenta, para no revelar qué emails están registrados. Al cambiar la clave se cierran todas las sesiones abiertas.
- Los links son **de un solo uso**: el token tiene 256 bits al azar y en la base se guarda sólo su hash SHA-256 (tabla `AuthToken`). Pedir uno nuevo anula el anterior. La web lo saca de la barra de direcciones apenas lo lee y no lo manda como `Referer`.
- Máximo 5 emails por hora por usuario o IP (`429` después).
- Si alguien registró una cuenta con un email ajeno, el dueño la recupera con "Olvidé mi contraseña" (o entrando con Google): la clave del intruso deja de servir y su sesión se cierra.
- Al entrar con Google con el email de una cuenta con clave: si el email **estaba confirmado**, se vinculan y la clave sigue sirviendo; si **no**, la clave se borra y se cierran las sesiones.
- Los emails salen por SMTP (`SMTP_URL`, `MAIL_FROM`). Sin SMTP, en desarrollo se imprimen en la consola de la API; en producción la API no arranca sin SMTP.

## Sesiones y cookies

Hay **una sola cookie**, `fino_session`, estrictamente necesaria:

| Atributo | Valor | Para qué |
|---|---|---|
| `HttpOnly` | sí | JavaScript no la puede leer, así que un script inyectado no la roba |
| `Secure` | en producción | sólo viaja por HTTPS |
| `SameSite` | `Lax` (o `None` si web y API están en dominios distintos) | otro sitio no la puede usar en un POST |
| Duración | 30 días clientes, 12 h personal | |

- El contenido es un JWT firmado con `JWT_SECRET` (HS256, algoritmo fijo). No lleva datos personales: sólo el id, el rol y una versión de sesión.
- El **rol se lee siempre de la base**, no de la cookie: si a alguien del staff le sacan el permiso, lo pierde en el siguiente pedido (también en el tiempo real).
- **Versión de sesión** (`User.sesionVersion`): subirla invalida todas las cookies emitidas para ese usuario. Se usa al eliminar la cuenta, al elegir una clave nueva y cuando una cuenta con clave sin confirmar pasa a Google.
- Como sólo hay una cookie técnica, **no hace falta banner de cookies**; igual se informa en `/privacidad`. El carrito vive en `localStorage` y no sale del navegador.

## Ataques desde otros sitios (CSRF) y cabeceras

- Cualquier POST/PATCH/DELETE que trae un `Origin` que no es la web ni la app del local se rechaza con 403 (`origen_no_permitido`), aunque traiga la cookie.
- CORS sólo acepta `WEB_URL` y `LOCAL_URL` con credenciales.
- `helmet` agrega HSTS, `nosniff`, `X-Frame-Options`, CSP para las respuestas de la API y saca `X-Powered-By`.
- Todos los datos que entran se validan con zod; las consultas van por Prisma (parametrizadas, sin SQL armado a mano). React escapa todo lo que muestra; no hay `innerHTML`.

## Claves de APIs y secretos

- Viven sólo en `.env` (fuera de git) o en las variables del hosting. El Client ID de Google no es secreto; el resto sí.
- En producción (`NODE_ENV=production`) **la API no arranca** si: `JWT_SECRET` falta, es corto (<32) o es el de ejemplo; hay `MP_ACCESS_TOKEN` sin `MP_WEBHOOK_SECRET`; falta `SMTP_URL` o `MAIL_FROM`; alguna URL no es `https://`; la base está en otro servidor sin `sslmode=require`.
- El seed se niega a crear el admin y el staff con `fino1234` en producción.
- Los webhooks de Mercado Pago se aceptan sólo con firma válida (`x-signature`), y el pago se vuelve a consultar en Mercado Pago antes de darlo por bueno.
- Si un secreto se filtra: cambiarlo en el hosting y reiniciar. Cambiar `JWT_SECRET` cierra todas las sesiones.

## Datos personales y cifrado

- **En tránsito:** HTTPS entre el navegador y la API (obligatorio en producción) y `sslmode=require` entre la API y la base.
- **En reposo:** contraseñas con bcrypt. Nombre, email y teléfono se guardan legibles porque el local los necesita (y busca pedidos por teléfono); el cifrado del disco lo da el proveedor de la base (Neon, Supabase, RDS, Railway, etc. lo traen activado). Cifrar campo por campo rompería esa búsqueda y no protege de nada si la API está comprometida.
- **Pagos:** de Mercado Pago se guarda sólo id, estado, monto, medio y fechas (`minimalPayment`). Nunca tarjeta, DNI ni email del pagador.
- **Minimización:** se piden sólo nombre, email y teléfono.
- **Derecho de supresión:** "Eliminar mi cuenta" en Mis pedidos borra nombre, email y teléfono, cierra todas las sesiones y deja los pedidos anónimos (son registros de ventas). No se puede con un pedido en curso.

## Ley 25.326 (Protección de Datos Personales): pendientes antes de publicar

1. Completar en `apps/web/src/screens/PrivacyScreen.jsx` la **razón social, el CUIT y un email de contacto** del responsable (`RESPONSABLE`).
2. **Inscribir la base de datos de clientes** en el Registro Nacional de Bases de Datos de la AAIP (trámite gratuito en argentina.gob.ar).
3. Si se agregan analíticas, píxeles o publicidad: actualizar la política y pedir consentimiento antes de cargarlos.

## Pendientes técnicos (no bloquean, conviene hacerlos)

- **CSP de la web y la app del local:** se configura en el hosting (cabecera `Content-Security-Policy`). Sugerida: `default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com/gsi/ <API_URL> wss://<API_HOST>; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; frame-ancestors 'none'`.
- **Límites de intentos en memoria:** sirven con una sola instancia de la API. Con varias, pasarlos a Redis.
- **`npm audit`:** quedan 4 avisos "high" en el CLI de Prisma (`effect`, `deepmerge-ts`). Sólo corren al migrar, no en el servidor; se van al actualizar a Prisma 7 (cambio grande, aparte).
- **Dominio de los emails:** configurar SPF, DKIM y DMARC en el dominio de `MAIL_FROM` (el proveedor SMTP da los registros DNS) para que no caigan en spam.
- **Backups** automáticos de la base (el proveedor suele traerlos; activarlos y probar una restauración).
