import nodemailer from 'nodemailer'

/**
 * Envío de emails. Con SMTP_URL usa ese servidor (Brevo, Resend, Gmail, etc.).
 * Sin SMTP_URL (sólo en desarrollo: en producción la API no arranca) imprime el email en la consola.
 * @returns {{send: (msg: {to: string, subject: string, text: string, html: string}) => Promise<void>}}
 */
export function createMailer(config) {
  if (!config.smtpUrl) {
    return {
      async send(msg) {
        console.log(`\n[email de desarrollo, sin SMTP] Para: ${msg.to}\nAsunto: ${msg.subject}\n${msg.text}\n`)
      },
    }
  }
  const transport = nodemailer.createTransport(config.smtpUrl)
  return {
    async send(msg) {
      await transport.sendMail({ from: config.mailFrom, ...msg })
    },
  }
}
