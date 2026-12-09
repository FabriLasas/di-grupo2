// "Jornada": de 6:00 a 6:00 del día siguiente, hora de Buenos Aires (UTC-3 todo el año, sin horario de verano).
// Un turno que cierra a la 1 de la mañana queda entero en el día en que empezó.

export const TZ_OFFSET_H = 3
export const CORTE_JORNADA_H = 6
const DAY = 86_400_000
const SHIFT = (TZ_OFFSET_H + CORTE_JORNADA_H) * 3_600_000

/** 'YYYY-MM-DD' de la jornada a la que pertenece un instante. */
export function jornadaDe(date) {
  return new Date(date.getTime() - SHIFT).toISOString().slice(0, 10)
}
/** Instante (UTC) en que empieza la jornada 'YYYY-MM-DD'. */
export function inicioJornada(iso) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + SHIFT)
}
/** Suma (o resta) días a una fecha 'YYYY-MM-DD'. */
export function sumarDias(iso, n) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
}
/** Cantidad de días entre dos fechas 'YYYY-MM-DD', contando ambas. */
export function diasEntre(desde, hasta) {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DAY) + 1
}
/** 0 = domingo … 6 = sábado, de una fecha 'YYYY-MM-DD'. */
export function diaSemana(iso) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay()
}
