import { Router } from 'express'
import { registerSchema, loginSchema, googleLoginSchema, updateMeSchema, emailTokenSchema, forgotSchema, resetPasswordSchema, changePasswordSchema } from '@fino/shared'
import { HttpError, validate } from '../lib/errors.js'
import { requireAuth } from './middleware.js'
import { exportUserData } from './export.js'
import { publicUser, hashPassword, checkPassword, setSessionCookie, clearSessionCookie } from './service.js'
import { issueToken, consumeToken } from './tokens.js'
import { verifyEmailMail, resetPasswordMail } from '../mail/templates.js'

const LINK_INVALIDO = 'El link venció o ya se usó. Pedí uno nuevo.'

export function authRoutes(deps) {
  const { prisma, config, clock } = deps
  const r = Router()

  /** Manda el link para confirmar el email. Si el envío falla no corta el pedido: se puede reenviar. */
  async function sendVerification(user) {
    try {
      const token = await issueToken(prisma, user.id, 'verificar_email', clock.now())
      await deps.mailer.send({ to: user.email, ...verifyEmailMail({ nombre: user.nombre, url: `${config.webUrl}/verificar?token=${token}` }) })
    } catch (err) {
      console.error('No se pudo mandar el email de verificación:', err.message)
    }
  }

  // La web pregunta acá si muestra el botón de Google (así el Client ID vive sólo en el .env de la API)
  r.get('/config', (_req, res) => res.json({ googleClientId: deps.google ? config.googleClientId : null }))

  r.post('/register', deps.limits.signup, validate(registerSchema), async (req, res) => {
    const { nombre, email, telefono, password } = req.body
    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing?.googleId) throw new HttpError(409, 'cuenta_google', 'Esa cuenta ingresa con Google. Usá el botón de Google.')
    if (existing) throw new HttpError(409, 'email_en_uso', 'Ya hay una cuenta con ese email. Si no te acordás la clave, recuperala.')
    const user = await prisma.user.create({ data: { nombre, email, telefono, passwordHash: await hashPassword(password), rol: 'cliente' } })
    await sendVerification(user)
    setSessionCookie(res, user, config)
    res.status(201).json({ user: publicUser(user) })
  })

  r.post('/login', deps.limits.login, validate(loginSchema), async (req, res) => {
    const user = await prisma.user.findUnique({ where: { email: req.body.email } })
    if (user && !user.passwordHash && user.googleId) throw new HttpError(401, 'cuenta_google', 'Esa cuenta ingresa con Google. Usá el botón de Google.')
    if (!user || !(await checkPassword(req.body.password, user.passwordHash))) {
      throw new HttpError(401, 'credenciales_invalidas', 'Email o contraseña incorrectos.')
    }
    if (!user.activo) throw new HttpError(403, 'cuenta_desactivada', 'Tu usuario está dado de baja. Hablá con el encargado del local.')
    setSessionCookie(res, user, config)
    res.json({ user: publicUser(user) })
  })

  r.post('/google', deps.limits.signup, validate(googleLoginSchema), async (req, res) => {
    if (!deps.google) throw new HttpError(503, 'google_no_configurado', 'El ingreso con Google no está disponible.')
    let g
    try { g = await deps.google(req.body.credential) } catch { g = null }
    if (!g?.sub || !g.email || !g.emailVerified) throw new HttpError(401, 'google_invalido', 'No pudimos validar tu cuenta de Google. Probá de nuevo.')

    let user = await prisma.user.findUnique({ where: { googleId: g.sub } })
    if (!user) {
      const byEmail = await prisma.user.findUnique({ where: { email: g.email } })
      if (byEmail && byEmail.rol !== 'cliente') throw new HttpError(403, 'google_solo_clientes', 'El personal del local ingresa con email y contraseña.')
      if (!byEmail) {
        user = await prisma.user.create({ data: { nombre: (g.nombre || g.email.split('@')[0]).slice(0, 60), email: g.email, googleId: g.sub, emailVerificadoEn: clock.now(), rol: 'cliente' } })
      } else if (byEmail.emailVerificadoEn) {
        // El dueño ya había confirmado el email: misma persona, se vincula y la clave sigue sirviendo.
        user = await prisma.user.update({ where: { id: byEmail.id }, data: { googleId: g.sub } })
      } else {
        // Cuenta con clave sin confirmar: cualquiera pudo crearla con un email ajeno. Google sí probó
        // quién es el dueño: la cuenta pasa a Google, se borra la clave y se cierran las sesiones abiertas.
        user = await prisma.user.update({ where: { id: byEmail.id }, data: { googleId: g.sub, emailVerificadoEn: clock.now(), passwordHash: null, sesionVersion: { increment: 1 } } })
      }
    }
    if (user.rol !== 'cliente') throw new HttpError(403, 'google_solo_clientes', 'El personal del local ingresa con email y contraseña.')
    setSessionCookie(res, user, config)
    res.json({ user: publicUser(user) })
  })

  // Link del email "Confirmá tu email". No pide sesión: se puede abrir en otro navegador o en el celular.
  r.post('/verify-email', deps.limits.login, validate(emailTokenSchema), async (req, res) => {
    const userId = await consumeToken(prisma, req.body.token, 'verificar_email', clock.now())
    if (!userId) throw new HttpError(400, 'link_invalido', LINK_INVALIDO)
    const user = await prisma.user.update({ where: { id: userId }, data: { emailVerificadoEn: clock.now() } })
    res.json({ user: publicUser(user) })
  })

  r.post('/verify-email/resend', requireAuth(deps), deps.limits.mail, async (req, res) => {
    if (req.user.emailVerificado) return res.status(204).end()
    await sendVerification(req.user)
    res.status(204).end()
  })

  // Siempre responde lo mismo, exista o no la cuenta: así no sirve para averiguar qué emails están registrados.
  r.post('/forgot-password', deps.limits.mail, validate(forgotSchema), async (req, res) => {
    const user = await prisma.user.findUnique({ where: { email: req.body.email } })
    if (user?.activo) {
      try {
        const token = await issueToken(prisma, user.id, 'recuperar_clave', clock.now())
        await deps.mailer.send({ to: user.email, ...resetPasswordMail({ nombre: user.nombre, url: `${config.webUrl}/recuperar?token=${token}` }) })
      } catch (err) {
        console.error('No se pudo mandar el email para recuperar la clave:', err.message)
      }
    }
    res.status(204).end()
  })

  // Clave nueva desde el link: confirma el email (llegó al buzón), cierra todas las sesiones viejas y abre una nueva.
  r.post('/reset-password', deps.limits.login, validate(resetPasswordSchema), async (req, res) => {
    const userId = await consumeToken(prisma, req.body.token, 'recuperar_clave', clock.now())
    if (!userId) throw new HttpError(400, 'link_invalido', LINK_INVALIDO)
    const current = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    if (!current.activo) throw new HttpError(403, 'cuenta_desactivada', 'Tu usuario está dado de baja. Hablá con el encargado del local.')
    const user = await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(req.body.password), emailVerificadoEn: current.emailVerificadoEn ?? clock.now(), sesionVersion: { increment: 1 } },
    })
    setSessionCookie(res, user, config)
    res.json({ user: publicUser(user) })
  })

  // Cambiar la clave estando adentro: pide la actual, cierra las otras sesiones y deja abierta esta.
  r.post('/password', requireAuth(deps), deps.limits.login, validate(changePasswordSchema), async (req, res) => {
    const current = await prisma.user.findUniqueOrThrow({ where: { id: req.user.id } })
    if (!current.passwordHash) throw new HttpError(400, 'cuenta_google', 'Tu cuenta entra con Google, no tiene clave.')
    if (!(await checkPassword(req.body.actual, current.passwordHash))) throw new HttpError(400, 'clave_incorrecta', 'La clave actual no es correcta.')
    const user = await prisma.user.update({
      where: { id: current.id },
      data: { passwordHash: await hashPassword(req.body.nueva), sesionVersion: { increment: 1 } },
    })
    setSessionCookie(res, user, config)
    res.status(204).end()
  })

  r.post('/logout', (_req, res) => { clearSessionCookie(res, config); res.status(204).end() })

  r.get('/me', requireAuth(deps), (req, res) => res.json({ user: req.user }))

  r.patch('/me', requireAuth(deps), validate(updateMeSchema), async (req, res) => {
    const { nombre, telefono } = req.body
    const user = await prisma.user.update({ where: { id: req.user.id }, data: { nombre, telefono } })
    res.json({ user: publicUser(user) })
  })

  // Derecho de acceso (Ley 25.326, art. 14): todo lo que guardamos de la persona, en un archivo.
  r.get('/me/export', requireAuth(deps), deps.limits.account, async (req, res) => {
    if (req.user.rol !== 'cliente') throw new HttpError(403, 'sin_permiso', 'La descarga de datos es para clientes.')
    res.set({ 'Content-Disposition': 'attachment; filename="fino-mis-datos.json"', 'Cache-Control': 'no-store' })
    res.json(await exportUserData(prisma, req.user.id, deps.clock.now()))
  })

  // Derecho de supresión (Ley 25.326): se borran los datos personales. Los pedidos quedan
  // (sin nombre, email ni teléfono) porque son registros de ventas.
  r.delete('/me', requireAuth(deps), async (req, res) => {
    if (req.user.rol !== 'cliente') throw new HttpError(403, 'sin_permiso', 'Las cuentas del local las da de baja un administrador.')
    const activo = await prisma.order.count({ where: { clienteId: req.user.id, estado: { in: ['pendiente_pago', 'por_aceptar', 'en_cocina', 'para_retirar'] } } })
    if (activo) throw new HttpError(409, 'pedido_en_curso', 'Tenés un pedido en curso. Podés eliminar tu cuenta cuando lo retires o se cancele.')
    await prisma.$transaction([
      prisma.authToken.deleteMany({ where: { userId: req.user.id } }),
      prisma.pushSubscription.deleteMany({ where: { userId: req.user.id } }),
      prisma.user.update({
        where: { id: req.user.id },
        data: { nombre: 'Cuenta eliminada', email: `eliminada-${req.user.id}@fino.invalid`, telefono: '', passwordHash: null, googleId: null, emailVerificadoEn: null, sesionVersion: { increment: 1 } },
      }),
    ])
    clearSessionCookie(res, config)
    res.status(204).end()
  })

  return r
}
