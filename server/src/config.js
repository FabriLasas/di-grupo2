const PLACEHOLDERS = new Set(['', 'dev-secret', 'cambiar-esto', 'changeme', 'secret'])

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production'
  return {
    port: Number(env.PORT || 4000),
    jwtSecret: env.JWT_SECRET || 'dev-secret',
    production,
    // 'lax' si web y API comparten dominio; 'none' si están en dominios distintos (exige HTTPS)
    cookieSameSite: env.COOKIE_SAMESITE === 'none' ? 'none' : 'lax',
    // Client ID web de Google Cloud; vacío = sin botón "Continuar con Google"
    googleClientId: env.GOOGLE_CLIENT_ID || '',
    // Emails (confirmar email y recuperar clave). Sin SMTP_URL se imprimen en la consola.
    smtpUrl: env.SMTP_URL || '',
    mailFrom: env.MAIL_FROM || 'FINO <no-responder@fino.local>',
    // Notificaciones en el celular (Web Push). Sin claves VAPID no se ofrece el botón "Avisame".
    vapidPublicKey: env.VAPID_PUBLIC_KEY || '',
    vapidPrivateKey: env.VAPID_PRIVATE_KEY || '',
    vapidSubject: env.VAPID_SUBJECT || 'mailto:no-responder@fino.local',
    mpAccessToken: env.MP_ACCESS_TOKEN || '',
    mpWebhookSecret: env.MP_WEBHOOK_SECRET || '',
    publicUrl: env.PUBLIC_URL || 'http://localhost:4000',
    webUrl: env.WEB_URL || 'http://localhost:5173',
    localUrl: env.LOCAL_URL || 'http://localhost:5174',
    // Límite de intentos (por IP). En los tests se apaga salvo que el test lo prenda.
    rateLimit: env.NODE_ENV !== 'test',
  }
}

/**
 * En producción, frena el arranque si falta un secreto o quedó el valor de ejemplo.
 * Devuelve la lista de problemas (vacía = OK) para poder testearlo.
 * @param {ReturnType<typeof loadConfig>} config
 */
export function configProblems(config, env = process.env) {
  if (!config.production) return []
  const p = []
  if (PLACEHOLDERS.has(config.jwtSecret) || config.jwtSecret.length < 32) {
    p.push('JWT_SECRET falta o es débil: generá uno con `node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"`.')
  }
  if (config.mpAccessToken && (PLACEHOLDERS.has(config.mpWebhookSecret) || config.mpWebhookSecret.length < 16)) {
    p.push('MP_WEBHOOK_SECRET falta: copiá la clave secreta de webhooks del panel de Mercado Pago.')
  }
  if (!config.smtpUrl) p.push('SMTP_URL falta: sin eso no llegan los emails para confirmar la cuenta ni para recuperar la clave.')
  if (config.smtpUrl && !env.MAIL_FROM) p.push('MAIL_FROM falta: poné el remitente, por ejemplo "FINO <hola@tudominio.com>".')
  if (!!config.vapidPublicKey !== !!config.vapidPrivateKey) p.push('VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY van juntas: generalas con `npx web-push generate-vapid-keys`.')
  if (config.vapidPublicKey && !env.VAPID_SUBJECT) p.push('VAPID_SUBJECT falta: poné un contacto, por ejemplo "mailto:hola@tudominio.com".')
  if (config.mpAccessToken.startsWith('TEST-xxxx')) p.push('MP_ACCESS_TOKEN tiene el valor de ejemplo.')
  for (const k of ['publicUrl', 'webUrl', 'localUrl']) {
    if (!config[k].startsWith('https://')) p.push(`${k.replace('Url', '').toUpperCase()}_URL tiene que ser https:// en producción.`)
  }
  const db = env.DATABASE_URL ?? ''
  if (db && !/sslmode=(require|verify-ca|verify-full)/.test(db) && !/@(localhost|127\.0\.0\.1|db)[:/]/.test(db)) {
    p.push('DATABASE_URL apunta a otro servidor sin cifrado: agregá ?sslmode=require.')
  }
  return p
}
