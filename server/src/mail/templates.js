// Emails de FINO. Texto plano + HTML simple con los colores de la marca.
// Todo lo que viene del usuario (el nombre) se escapa antes de ponerlo en el HTML.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const firstName = (nombre) => String(nombre || '').trim().split(/\s+/)[0] || 'hola'

function html({ title, lines, cta, url, foot }) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#F2EEEA;font-family:Arial,Helvetica,sans-serif;color:#2B1215">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:18px;padding:28px">
<tr><td style="font-size:24px;font-weight:bold;color:#6E1C25;text-transform:uppercase">${esc(title)}</td></tr>
${lines.map((l) => `<tr><td style="padding-top:12px;font-size:15px;line-height:1.5">${esc(l)}</td></tr>`).join('')}
<tr><td style="padding:22px 0"><a href="${esc(url)}" style="display:inline-block;background:#6E1C25;color:#F2EEEA;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:12px">${esc(cta)}</a></td></tr>
<tr><td style="font-size:12px;color:#6B4B4F;line-height:1.5">${esc(foot)}<br><br>Si el botón no anda, copiá este link:<br><span style="word-break:break-all">${esc(url)}</span></td></tr>
</table></td></tr></table></body></html>`
}

export function verifyEmailMail({ nombre, url }) {
  const hola = `¡Hola, ${firstName(nombre)}!`
  const foot = 'El link vence en 48 horas. Si no creaste una cuenta en FINO, ignorá este email.'
  return {
    subject: 'Confirmá tu email en FINO',
    text: `${hola}\n\nPara confirmar tu email entrá a este link:\n${url}\n\n${foot}`,
    html: html({ title: 'Confirmá tu email', lines: [hola, 'Tocá el botón para confirmar que este email es tuyo.'], cta: 'Confirmar email', url, foot }),
  }
}

export function resetPasswordMail({ nombre, url }) {
  const hola = `¡Hola, ${firstName(nombre)}!`
  const foot = 'El link vence en 1 hora y sirve una sola vez. Si no lo pediste, ignorá este email: tu clave sigue igual.'
  return {
    subject: 'Elegí una clave nueva para FINO',
    text: `${hola}\n\nPara elegir una clave nueva entrá a este link:\n${url}\n\n${foot}`,
    html: html({ title: 'Clave nueva', lines: [hola, 'Pediste cambiar la clave de tu cuenta de FINO.'], cta: 'Elegir clave nueva', url, foot }),
  }
}

// ---------- Avisos de pedidos ----------
const ORDER_FOOT = 'Te mandamos este email porque hiciste un pedido en FINO.'

export function orderAcceptedMail({ nombre, numero, hora, url }) {
  const hola = `¡Hola, ${firstName(nombre)}!`
  const linea = `Fino aceptó tu pedido ${numero}. Pasá a retirarlo a las ${hora}.`
  return {
    subject: `Tu pedido ${numero} se retira a las ${hora}`,
    text: `${hola}\n\n${linea}\n\nSeguilo acá: ${url}\n\n${ORDER_FOOT}`,
    html: html({ title: 'Pedido aceptado', lines: [hola, linea], cta: 'Ver mi pedido', url, foot: ORDER_FOOT }),
  }
}

export function orderReadyMail({ nombre, numero, url, pagaEnLocal, total }) {
  const hola = `¡Hola, ${firstName(nombre)}!`
  const lineas = [hola, `Tu pedido ${numero} está listo. Mostrá el número en el mostrador.`]
  if (pagaEnLocal) lineas.push(`Total a pagar al retirar: ${total}.`)
  return {
    subject: `Tu pedido ${numero} está listo`,
    text: `${lineas.join('\n\n')}\n\n${url}\n\n${ORDER_FOOT}`,
    html: html({ title: '¡Está listo!', lines: lineas, cta: 'Ver mi pedido', url, foot: ORDER_FOOT }),
  }
}

export function orderRejectedMail({ nombre, numero, motivo, pagado, url }) {
  const hola = `Hola, ${firstName(nombre)}.`
  const lineas = [hola, `No pudimos tomar tu pedido ${numero}. ${motivo}`]
  lineas.push(pagado ? 'Te devolvemos el pago a Mercado Pago; puede tardar unos minutos en verse.' : 'No se te cobró nada.')
  return {
    subject: `No pudimos tomar tu pedido ${numero}`,
    text: `${lineas.join('\n\n')}\n\n${url}\n\n${ORDER_FOOT}`,
    html: html({ title: 'Pedido no tomado', lines: lineas, cta: 'Ver mi pedido', url, foot: ORDER_FOOT }),
  }
}
