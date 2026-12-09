import { HttpError } from '../lib/errors.js'
import { COOKIE, sessionUser, publicUser } from './service.js'

/** Carga req.user desde la cookie. 401 si no hay sesión, venció, el usuario ya no existe o se cerraron sus sesiones. */
export function requireAuth({ prisma, config }) {
  return async (req, _res, next) => {
    const user = await sessionUser(prisma, req.cookies?.[COOKIE], config.jwtSecret)
    if (!user) return next(new HttpError(401, 'no_autenticado', 'Iniciá sesión para continuar.'))
    req.user = publicUser(user)
    next()
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.rol)) return next(new HttpError(403, 'sin_permiso', 'No tenés permiso para esto.'))
    next()
  }
}
