import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { HttpError } from './errors.js'

/**
 * Freno contra CSRF: un POST/PATCH/DELETE que viene de un navegador trae el header Origin.
 * Si ese origen no es la web ni la app del local, se rechaza (aunque traiga la cookie de sesión).
 * Sin Origin (Mercado Pago, scripts del servidor) se deja pasar: ahí no hay cookie de un usuario.
 */
export function sameOriginOnly(allowed) {
  const ok = new Set(allowed)
  return (req, _res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next()
    const origin = req.get('origin')
    if (!origin || ok.has(origin)) return next()
    next(new HttpError(403, 'origen_no_permitido', 'Este pedido viene de un sitio no autorizado.'))
  }
}

const tooMany = (message) => (_req, _res, next) => next(new HttpError(429, 'demasiados_intentos', message))
const noop = (_req, _res, next) => next()

/** Límites de intentos (en memoria, por IP o por usuario). Apagados si config.rateLimit es false. */
export function createLimiters(config) {
  if (!config.rateLimit) return { api: noop, login: noop, signup: noop, orders: noop, mail: noop, account: noop }
  const base = { standardHeaders: 'draft-8', legacyHeaders: false }
  return {
    // tope general para cualquier ruta de la API
    api: rateLimit({ ...base, windowMs: 5 * 60_000, limit: 600, handler: tooMany('Demasiados pedidos seguidos. Esperá un momento.') }),
    // adivinar claves: 10 intentos fallidos cada 15 min por IP
    login: rateLimit({ ...base, windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, handler: tooMany('Demasiados intentos. Esperá 15 minutos y probá de nuevo.') }),
    // crear cuentas en masa
    signup: rateLimit({ ...base, windowMs: 60 * 60_000, limit: 20, handler: tooMany('Demasiadas cuentas creadas desde esta conexión. Probá más tarde.') }),
    // acciones de la cuenta que no mandan emails (avisos al celular, descargar mis datos): 30 por hora por usuario
    account: rateLimit({
      ...base, windowMs: 60 * 60_000, limit: 30,
      keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
      handler: tooMany('Hiciste muchos cambios seguidos. Esperá un rato y probá de nuevo.'),
    }),
    // usar la API para mandar emails en masa: 5 por hora (por usuario logueado o por IP)
    mail: rateLimit({
      ...base, windowMs: 60 * 60_000, limit: 5,
      keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
      handler: tooMany('Ya te mandamos varios emails. Revisá la carpeta de spam o esperá una hora.'),
    }),
    // pedidos falsos que llenan la tablet del local: 6 cada 10 min por usuario
    orders: rateLimit({
      ...base, windowMs: 10 * 60_000, limit: 6,
      keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
      handler: tooMany('Hiciste muchos pedidos seguidos. Esperá unos minutos o llamá al local.'),
    }),
  }
}
