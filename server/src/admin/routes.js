import { Router } from 'express'
import { z } from 'zod'
import { registerSchema } from '@fino/shared'
import { HttpError, validate } from '../lib/errors.js'
import { requireAuth, requireRole } from '../auth/middleware.js'
import { publicUser, hashPassword } from '../auth/service.js'
import { getStoreStatus, getSettings } from '../store/service.js'
import { reportRoutes } from '../reports/routes.js'

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:MM')
const horarioSchema = z.partialRecord(z.enum(['0', '1', '2', '3', '4', '5', '6']), z.array(z.tuple([hhmm, hhmm])).max(4))
const nombre = z.string().trim().min(1).max(60)
const precio = z.number().int().nonnegative().max(10_000_000)
const orden = z.number().int().min(0).max(10_000)
const algo = (schema) => schema.refine((d) => Object.keys(d).length > 0, { message: 'No mandaste ningún cambio.' })

const categoryCreate = z.object({ nombre, orden: orden.optional() })
const categoryPatch = algo(z.object({ nombre: nombre.optional(), orden: orden.optional(), activa: z.boolean().optional() }))
const productCreate = z.object({
  categoriaId: z.string().min(1), nombre, descripcion: z.string().trim().max(200).optional(),
  precioBase: precio, sinTacc: z.boolean().optional(), orden: orden.optional(),
})
const productPatch = algo(z.object({
  categoriaId: z.string().min(1).optional(), nombre: nombre.optional(), descripcion: z.string().trim().max(200).nullable().optional(),
  precioBase: precio.optional(), agotado: z.boolean().optional(), activo: z.boolean().optional(), sinTacc: z.boolean().optional(), orden: orden.optional(),
}))
const variantCreate = z.object({ nombre, precio, orden: orden.optional() })
const variantPatch = algo(z.object({ nombre: nombre.optional(), precio: precio.optional(), orden: orden.optional(), activa: z.boolean().optional() }))
const extraCreate = z.object({ nombre, precio })
const extraPatch = algo(z.object({ nombre: nombre.optional(), precio: precio.optional(), activo: z.boolean().optional() }))
const storePatch = algo(z.object({ abierto: z.boolean().optional(), horario: horarioSchema.optional(), demoraBaseMin: z.number().int().min(0).max(60).optional() }))

const staffUserSchema = registerSchema.extend({ rol: z.enum(['staff', 'admin']) })
const staffUserPatch = algo(z.object({
  nombre: registerSchema.shape.nombre.optional(), telefono: registerSchema.shape.telefono.optional(),
  rol: z.enum(['staff', 'admin']).optional(), activo: z.boolean().optional(),
}))
const staffPassword = z.object({ password: registerSchema.shape.password })
const agotadoSchema = z.object({ agotado: z.boolean() })

const STAFF_ROLES = ['staff', 'admin']

/** update de Prisma que convierte "registro inexistente" en 404. */
async function updateOr404(fn) {
  try { return await fn() } catch (e) {
    if (e?.code === 'P2025') throw new HttpError(404, 'no_encontrado', 'No existe ese registro.')
    throw e
  }
}

const staffDTO = (u) => ({ ...publicUser(u), activo: u.activo, creadoEn: u.creadoEn })

/** Siguiente número de orden: lo nuevo va al final. */
const nextOrden = async (model, where = {}) => ((await model.aggregate({ where, _max: { orden: true } }))._max.orden ?? -1) + 1

export function adminRoutes(deps) {
  const { prisma } = deps
  const r = Router()
  r.use(requireAuth(deps), requireRole('admin'))
  r.use('/reports', reportRoutes(deps))

  // ---------- Menú ----------

  /** Menú completo, incluido lo inactivo, para editarlo. */
  r.get('/menu', async (_req, res) => {
    const [categorias, extras] = await Promise.all([
      prisma.category.findMany({
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
        include: { productos: { orderBy: [{ orden: 'asc' }, { nombre: 'asc' }], include: { variants: { orderBy: { orden: 'asc' } } } } },
      }),
      prisma.extra.findMany({ orderBy: { nombre: 'asc' } }),
    ])
    res.json({
      categorias: categorias.map((c) => ({
        id: c.id, nombre: c.nombre, orden: c.orden, activa: c.activa,
        productos: c.productos.map((p) => ({
          id: p.id, categoriaId: p.categoriaId, nombre: p.nombre, descripcion: p.descripcion, precioBase: p.precioBase,
          sinTacc: p.sinTacc, agotado: p.agotado, activo: p.activo, orden: p.orden,
          variantes: p.variants.map((v) => ({ id: v.id, nombre: v.nombre, precio: v.precio, orden: v.orden, activa: v.activa })),
        })),
      })),
      extras: extras.map((e) => ({ id: e.id, nombre: e.nombre, precio: e.precio, activo: e.activo })),
    })
  })

  r.post('/categories', validate(categoryCreate), async (req, res) => {
    const category = await prisma.category.create({ data: { ...req.body, orden: req.body.orden ?? await nextOrden(prisma.category) } })
    res.status(201).json({ category })
  })

  r.patch('/categories/:id', validate(categoryPatch), async (req, res) => {
    const category = await updateOr404(() => prisma.category.update({ where: { id: req.params.id }, data: req.body }))
    res.json({ category })
  })

  const assertCategory = async (id) => {
    if (!(await prisma.category.findUnique({ where: { id } }))) throw new HttpError(404, 'no_encontrado', 'No existe esa categoría.')
  }

  r.post('/products', validate(productCreate), async (req, res) => {
    await assertCategory(req.body.categoriaId)
    const ordenNuevo = req.body.orden ?? await nextOrden(prisma.product, { categoriaId: req.body.categoriaId })
    const product = await prisma.product.create({ data: { ...req.body, orden: ordenNuevo } })
    res.status(201).json({ product })
  })

  r.patch('/products/:id', validate(productPatch), async (req, res) => {
    if (req.body.categoriaId) await assertCategory(req.body.categoriaId)
    const product = await updateOr404(() => prisma.product.update({ where: { id: req.params.id }, data: req.body }))
    res.json({ product })
  })

  r.post('/products/:id/variants', validate(variantCreate), async (req, res) => {
    if (!(await prisma.product.findUnique({ where: { id: req.params.id } }))) throw new HttpError(404, 'no_encontrado', 'No existe ese producto.')
    const ordenNuevo = req.body.orden ?? await nextOrden(prisma.variant, { productoId: req.params.id })
    const variant = await prisma.variant.create({ data: { ...req.body, orden: ordenNuevo, productoId: req.params.id } })
    res.status(201).json({ variant })
  })

  r.patch('/variants/:id', validate(variantPatch), async (req, res) => {
    const variant = await updateOr404(() => prisma.variant.update({ where: { id: req.params.id }, data: req.body }))
    res.json({ variant })
  })

  r.post('/extras', validate(extraCreate), async (req, res) => {
    const extra = await prisma.extra.create({ data: req.body })
    res.status(201).json({ extra })
  })

  r.patch('/extras/:id', validate(extraPatch), async (req, res) => {
    const extra = await updateOr404(() => prisma.extra.update({ where: { id: req.params.id }, data: req.body }))
    res.json({ extra })
  })

  // ---------- Local ----------

  /** Lo que se guarda (el flag "abierto", no si está abierto en este momento). */
  r.get('/store', async (_req, res) => {
    const s = await getSettings(prisma)
    res.json({ abierto: s.abierto, pausado: s.pausado, horario: s.horario, demoraBaseMin: s.demoraBaseMin })
  })

  r.patch('/store', validate(storePatch), async (req, res) => {
    await prisma.storeSettings.update({ where: { id: 1 }, data: req.body })
    const status = await getStoreStatus(prisma, deps.clock)
    deps.realtime.emitStore(status)
    res.json(status)
  })

  // ---------- Personal ----------

  r.get('/users', async (_req, res) => {
    const users = await prisma.user.findMany({ where: { rol: { in: STAFF_ROLES } }, orderBy: [{ activo: 'desc' }, { nombre: 'asc' }] })
    res.json({ users: users.map(staffDTO) })
  })

  r.post('/users', validate(staffUserSchema), async (req, res) => {
    const { nombre: n, email, telefono, password, rol } = req.body
    if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'email_en_uso', 'Ya hay una cuenta con ese email.')
    // el admin da de alta al personal con su email: se toma como confirmado
    const user = await prisma.user.create({ data: { nombre: n, email, telefono, rol, passwordHash: await hashPassword(password), emailVerificadoEn: deps.clock.now() } })
    res.status(201).json({ user: staffDTO(user) })
  })

  /** Solo usuarios del local: a un cliente no se lo edita desde acá. */
  const findStaff = async (id) => {
    const u = await prisma.user.findUnique({ where: { id } })
    if (!u || !STAFF_ROLES.includes(u.rol)) throw new HttpError(404, 'no_encontrado', 'No existe ese usuario del local.')
    return u
  }

  r.patch('/users/:id', validate(staffUserPatch), async (req, res) => {
    const target = await findStaff(req.params.id)
    const { rol, activo } = req.body
    const pierdeAdmin = target.rol === 'admin' && target.activo && (rol === 'staff' || activo === false)
    if (target.id === req.user.id && (pierdeAdmin || activo === false)) {
      throw new HttpError(400, 'no_podes_cambiarte', 'No podés quitarte el rol de admin ni darte de baja. Pedíselo a otro admin.')
    }
    if (pierdeAdmin && (await prisma.user.count({ where: { rol: 'admin', activo: true } })) <= 1) {
      throw new HttpError(409, 'ultimo_admin', 'Tiene que quedar al menos un admin activo.')
    }
    // Dar de baja cierra todas sus sesiones abiertas (incluida la de la tablet).
    const data = { ...req.body, ...(activo === false && target.activo ? { sesionVersion: { increment: 1 } } : {}) }
    const user = await prisma.user.update({ where: { id: target.id }, data })
    res.json({ user: staffDTO(user) })
  })

  /** El admin le pone una clave nueva a alguien del local (por ejemplo, si se la olvidó). Cierra sus sesiones. */
  r.post('/users/:id/password', validate(staffPassword), async (req, res) => {
    const target = await findStaff(req.params.id)
    if (target.id === req.user.id) throw new HttpError(400, 'usar_mi_clave', 'Para tu propia clave usá "Cambiar mi clave".')
    await prisma.user.update({ where: { id: target.id }, data: { passwordHash: await hashPassword(req.body.password), sesionVersion: { increment: 1 } } })
    res.status(204).end()
  })

  return r
}

/** PATCH /api/staff/products/:id {agotado}: el personal marca lo que se terminó durante el servicio. */
export function staffProductRoutes(deps) {
  const { prisma } = deps
  const r = Router()
  r.use(requireAuth(deps), requireRole('staff', 'admin'))
  r.patch('/:id', validate(agotadoSchema), async (req, res) => {
    const product = await updateOr404(() => prisma.product.update({ where: { id: req.params.id }, data: { agotado: req.body.agotado } }))
    res.json({ product: { id: product.id, nombre: product.nombre, agotado: product.agotado } })
  })
  return r
}
