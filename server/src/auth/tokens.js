import crypto from 'node:crypto'

const HOUR = 60 * 60 * 1000
/** Cuánto dura cada link. El de recuperar clave es corto porque da acceso a la cuenta. */
export const TOKEN_TTL = { verificar_email: 48 * HOUR, recuperar_clave: 1 * HOUR }

const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex')

/**
 * Crea un link de un solo uso. En la base queda sólo el hash: si alguien lee la base, no puede usarlo.
 * Pedir uno nuevo anula el anterior del mismo tipo.
 * @param {'verificar_email'|'recuperar_clave'} tipo
 * @returns {Promise<string>} token para poner en el link (256 bits al azar)
 */
export async function issueToken(prisma, userId, tipo, now) {
  const token = crypto.randomBytes(32).toString('base64url')
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, tipo } }),
    prisma.authToken.create({ data: { userId, tipo, hash: sha256(token), vence: new Date(now.getTime() + TOKEN_TTL[tipo]) } }),
  ])
  return token
}

/**
 * Usa un token: lo borra (aunque esté vencido) y devuelve el userId si era válido.
 * @returns {Promise<string|null>}
 */
export async function consumeToken(prisma, token, tipo, now) {
  const row = await prisma.authToken.findUnique({ where: { hash: sha256(token) } })
  if (!row || row.tipo !== tipo) return null
  // deleteMany por id: si llegan dos clics a la vez, sólo uno lo borra y sólo ése sigue
  const { count } = await prisma.authToken.deleteMany({ where: { id: row.id } })
  if (!count || row.vence <= now) return null
  return row.userId
}
