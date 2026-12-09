import { formatOrderNumber } from '@fino/shared'

/**
 * Todo lo que FINO guarda de un cliente (derecho de acceso, Ley 25.326 art. 14).
 * No incluye datos de otras personas: de las notas del local va el texto, no quién la escribió.
 * @param {import('@prisma/client').PrismaClient} prisma
 */
export async function exportUserData(prisma, userId, now) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      push: { select: { creadoEn: true } },
      pedidos: {
        orderBy: { creadoEn: 'asc' },
        include: {
          items: { include: { producto: { select: { nombre: true } }, variante: { select: { nombre: true } }, extras: { include: { extra: { select: { nombre: true } } } } } },
          payments: { orderBy: { creadoEn: 'asc' }, select: { estado: true, monto: true, mpPaymentId: true, creadoEn: true } },
          notas: { orderBy: { creadoEn: 'asc' }, select: { texto: true, creadoEn: true } },
        },
      },
    },
  })
  return {
    generado: now.toISOString(),
    explicacion: 'Estos son todos los datos que FINO guarda de tu cuenta. Los pagos con Mercado Pago los procesa Mercado Pago: acá solo está el estado y el monto.',
    cuenta: {
      nombre: user.nombre,
      email: user.email,
      emailConfirmado: user.emailVerificadoEn,
      telefono: user.telefono,
      entraConGoogle: !!user.googleId,
      tieneClave: !!user.passwordHash,
      creada: user.creadoEn,
    },
    avisosEnElCelular: user.push.map((p) => ({ activadoEl: p.creadoEn })),
    pedidos: user.pedidos.map((o) => ({
      numero: formatOrderNumber(o.numero),
      estado: o.estado,
      creado: o.creadoEn,
      aceptado: o.aceptadoEn,
      retiroEstimado: o.retiroEstimado,
      listo: o.listoEn,
      entregado: o.entregadoEn,
      motivoRechazo: o.motivoRechazo,
      formaDePago: o.metodoPago === 'mp' ? 'Mercado Pago' : o.detallePagoLocal === 'tarjeta' ? 'Tarjeta en el local' : 'Efectivo en el local',
      pagaCon: o.pagaCon,
      total: o.total,
      tuNota: o.nota,
      productos: o.items.map((i) => ({
        cantidad: i.cantidad,
        producto: i.variante ? `${i.producto.nombre} ${i.variante.nombre}` : i.producto.nombre,
        extras: i.extras.map((e) => e.extra.nombre),
        aclaracion: i.aclaracion,
        sinTacc: i.sinTacc,
        precioUnitario: i.precioUnitario,
      })),
      pagos: o.payments.map((p) => ({ estado: p.estado, monto: p.monto, idDeMercadoPago: p.mpPaymentId, fecha: p.creadoEn })),
      notasDelLocal: o.notas.map((n) => ({ texto: n.texto, fecha: n.creadoEn })),
    })),
  }
}
