import { OAuth2Client } from 'google-auth-library'

/**
 * Verifica el ID token de "Continuar con Google" (firma, emisor, vencimiento y audiencia).
 * @param {string} clientId  GOOGLE_CLIENT_ID de Google Cloud
 * @returns {(credential: string) => Promise<{sub: string, email: string, emailVerified: boolean, nombre: string}>}
 */
export function createGoogleVerifier(clientId) {
  const client = new OAuth2Client(clientId)
  return async (credential) => {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId })
    const p = ticket.getPayload()
    return { sub: p.sub, email: String(p.email ?? '').toLowerCase(), emailVerified: p.email_verified === true, nombre: p.name ?? '' }
  }
}
