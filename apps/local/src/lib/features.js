/**
 * Impresión desde la app (reimprimir el ticket del pedido e imprimir el cierre).
 * Apagada: el local comanda en Maxirest y Maxirest imprime. Se prende con VITE_IMPRESION=1 al compilar.
 */
export const printingEnabled = () => import.meta.env.VITE_IMPRESION === '1'
