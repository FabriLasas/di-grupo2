import { formatPrice } from '@fino/shared'
import { orderAcceptedMail, orderReadyMail, orderRejectedMail } from '../mail/templates.js'

const hhmm = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const MOTIVO = {
  sin_stock: 'Se quedaron sin stock de uno de los productos.',
  local_cerrando: 'El local está cerrando.',
  demasiados_pedidos: 'El local tiene demasiados pedidos en este momento.',
  otro: 'El local no pudo tomarlo.',
}

/** Texto del aviso para cada evento que le importa al cliente. null = no se avisa. */
export function messageFor(order, evento) {
  const num = order.numeroLabel
  const pagaEnLocal = order.metodoPago === 'local'
  switch (evento) {
    case 'aceptar': {
      const hora = hhmm.format(new Date(order.retiroEstimado))
      return { kind: 'aceptado', title: '¡Pedido aceptado!', body: `Pedido ${num}: pasá a retirarlo a las ${hora}.`, hora }
    }
    case 'listo':
      return { kind: 'listo', title: '¡Tu pedido está listo!', body: `Pedido ${num}: ya podés pasar a retirarlo.${pagaEnLocal ? ` Total a pagar: ${formatPrice(order.total)}.` : ''}` }
    case 'rechazar': {
      const pagado = order.metodoPago === 'mp' && ['devuelto', 'devolucion_pendiente'].includes(order.pago?.estado)
      const motivo = MOTIVO[order.motivoRechazo] ?? MOTIVO.otro
      return { kind: 'rechazado', title: 'No pudimos tomar tu pedido', body: `Pedido ${num}: ${motivo}${pagado ? ' Te devolvemos el pago a Mercado Pago.' : ''}`, motivo, pagado }
    }
    default: return null
  }
}

/**
 * Avisa al cliente por email (si confirmó el email) y por notificación en sus celulares.
 * Nunca lanza: un aviso que falla no puede frenar el pedido.
 */
export async function notifyCustomer(deps, order, evento) {
  const msg = messageFor(order, evento)
  if (!msg) return
  const { prisma, mailer, pusher, config } = deps
  const user = await prisma.user.findUnique({ where: { id: order.clienteId }, include: { push: true } })
  if (!user || user.rol !== 'cliente') return
  const url = `${config.webUrl}/pedido/${order.id}`
  const jobs = []

  // Email solo a direcciones confirmadas: si alguien se registró con un email ajeno, el dueño no recibe pedidos de otro.
  if (user.emailVerificadoEn) {
    const data = { nombre: user.nombre, numero: order.numeroLabel, url, ...msg, total: formatPrice(order.total), pagaEnLocal: order.metodoPago === 'local' }
    const mail = msg.kind === 'aceptado' ? orderAcceptedMail(data) : msg.kind === 'listo' ? orderReadyMail(data) : orderRejectedMail(data)
    jobs.push(mailer.send({ to: user.email, ...mail }).catch((err) => console.error('Aviso por email:', err.message)))
  }

  if (pusher) {
    const payload = { title: msg.title, body: msg.body, url: `/pedido/${order.id}`, tag: `pedido-${order.id}` }
    for (const sub of user.push) {
      jobs.push(pusher.send(sub, payload).catch(async (err) => {
        // 404/410: el navegador dio de baja la suscripción; se borra para no reintentar
        if (err?.statusCode === 404 || err?.statusCode === 410) await prisma.pushSubscription.deleteMany({ where: { id: sub.id } })
        else console.error('Aviso push:', err?.message ?? err)
      }))
    }
  }
  await Promise.all(jobs)
}
