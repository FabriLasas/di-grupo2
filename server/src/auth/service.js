import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

export const COOKIE = 'fino_session'
const STAFF_MS = 12 * 60 * 60 * 1000
const CLIENT_MS = 30 * 24 * 60 * 60 * 1000

export const publicUser = (u) => ({
  id: u.id, nombre: u.nombre, email: u.email, telefono: u.telefono, rol: u.rol, emailVerificado: !!u.emailVerificadoEn,
  // para "Mi cuenta": si puede cambiar la clave o tiene que crearla (cuentas de Google)
  tieneClave: !!u.passwordHash, conGoogle: !!u.googleId,
})
export const hashPassword = (p) => bcrypt.hash(p, 10)

// Hash de una clave cualquiera: si el email no existe se compara igual contra esto,
// así la respuesta tarda lo mismo y no se puede adivinar qué emails tienen cuenta.
const DUMMY_HASH = bcrypt.hashSync('clave-que-nadie-usa-' + Math.random(), 10)
/** Compara la clave contra el hash (o contra uno falso si no hay usuario/clave). */
export async function checkPassword(p, hash) {
  const ok = await bcrypt.compare(p, hash || DUMMY_HASH)
  return ok && !!hash
}

/** @returns {{token: string, maxAgeMs: number}} */
export function signSession(user, secret) {
  const maxAgeMs = user.rol === 'cliente' ? CLIENT_MS : STAFF_MS
  const token = jwt.sign({ sub: user.id, rol: user.rol, v: user.sesionVersion ?? 0 }, secret, { algorithm: 'HS256', expiresIn: Math.floor(maxAgeMs / 1000) })
  return { token, maxAgeMs }
}

/** @returns {{sub: string, rol: string, v?: number} | null} */
export function verifySession(token, secret) {
  if (!token) return null
  try { return jwt.verify(token, secret, { algorithms: ['HS256'] }) } catch { return null }
}

/**
 * Usuario de una cookie de sesión, leído de la base (rol actual, no el de la cookie).
 * null si la cookie es inválida, venció, el usuario no existe o se cerraron todas sus sesiones.
 */
export async function sessionUser(prisma, token, secret) {
  const claims = verifySession(token, secret)
  if (!claims) return null
  const user = await prisma.user.findUnique({ where: { id: claims.sub } })
  if (!user || !user.activo || (claims.v ?? 0) !== user.sesionVersion) return null
  return user
}

const cookieOpts = (config) => ({
  httpOnly: true,
  sameSite: config.cookieSameSite,
  secure: config.production || config.cookieSameSite === 'none',
  path: '/',
})

export function setSessionCookie(res, user, config) {
  const { token, maxAgeMs } = signSession(user, config.jwtSecret)
  res.cookie(COOKIE, token, { ...cookieOpts(config), maxAge: maxAgeMs })
}

export function clearSessionCookie(res, config) {
  res.clearCookie(COOKIE, cookieOpts(config))
}
