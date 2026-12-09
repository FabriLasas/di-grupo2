import { Link } from 'react-router'

// Completar con la razón social, el CUIT y un email de contacto antes de publicar.
const RESPONSABLE = 'FINO'
const ACTUALIZADA = '25 de noviembre de 2026'

/** Política de privacidad y de cookies (Ley 25.326 de Protección de Datos Personales). */
export function PrivacyScreen() {
  return (
    <article className="card legal">
      <h1 className="h-sm">Privacidad y cookies</h1>
      <p className="hint">Última actualización: {ACTUALIZADA}</p>

      <h2>Quién cuida tus datos</h2>
      <p>{RESPONSABLE} es responsable de los datos que cargás al pedir en esta web. Los usamos sólo para tomar, preparar y entregarte tus pedidos.</p>

      <h2>Qué datos guardamos</h2>
      <ul>
        <li><b>Tu cuenta:</b> nombre, email y teléfono. Si entrás con Google, también el identificador de tu cuenta de Google (no tu clave).</li>
        <li><b>Tus pedidos:</b> productos, aclaraciones, notas, forma de pago y horarios.</li>
        <li><b>Pagos:</b> los procesa Mercado Pago. Nosotros guardamos sólo el estado y el monto del pago: nunca los datos de tu tarjeta, tu DNI ni los datos de tu cuenta de Mercado Pago.</li>
      </ul>

      <h2>Para qué los usamos</h2>
      <p>Para preparar tu pedido, avisarte cuándo está listo y llamarte si pasa algo con él. A tu email te escribimos para confirmar tu cuenta, cuando pedís recuperar la clave y con los avisos de tus pedidos (aceptado, listo o no tomado), sólo si confirmaste el email. Si tocás "Avisame cuando esté listo", también te mandamos esos avisos como notificación a ese celular; se cortan al cerrar sesión o desde la configuración del navegador. No los vendemos, no los usamos para publicidad y no te mandamos promociones.</p>

      <h2>Con quién los compartimos</h2>
      <ul>
        <li><b>Mercado Pago</b>, si pagás online, para cobrar el pedido.</li>
        <li><b>Google</b>, sólo si elegís entrar con tu cuenta de Google.</li>
        <li>El proveedor que aloja nuestros servidores y el que envía nuestros emails, que no pueden usarlos para otra cosa.</li>
        <li>Si activás los avisos en el celular, el servicio de notificaciones de tu navegador (Google, Apple, Mozilla o Microsoft) los entrega cifrados: no puede leer su contenido.</li>
      </ul>

      <h2>Cómo los protegemos</h2>
      <p>Toda la comunicación viaja cifrada (HTTPS). Tu contraseña se guarda transformada con bcrypt: nadie, ni siquiera nosotros, puede leerla. El acceso a los pedidos está limitado al personal del local.</p>

      <h2>Cookies</h2>
      <p>Usamos <b>una sola cookie</b>, necesaria para que la web funcione:</p>
      <div className="cookie-table" role="table" aria-label="Cookies que usa la web">
        <div role="row"><span role="columnheader">Nombre</span><span role="columnheader">Para qué</span><span role="columnheader">Duración</span></div>
        <div role="row"><span role="cell"><code>fino_session</code></span><span role="cell">Mantener tu sesión abierta. No se puede leer desde JavaScript.</span><span role="cell">30 días o hasta que salgas</span></div>
      </div>
      <p>El carrito se guarda en tu navegador (almacenamiento local) y no se envía a ningún lado hasta que confirmás el pedido. No usamos cookies de publicidad ni de estadísticas. Si tocás &quot;Continuar con Google&quot;, Google usa sus propias cookies según su <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">política de privacidad</a>.</p>

      <h2>Cuánto tiempo los guardamos</h2>
      <p>Mientras tengas tu cuenta. Si la eliminás, borramos tu nombre, email y teléfono; los pedidos quedan sin datos personales porque son registros de ventas.</p>

      <h2>Tus derechos</h2>
      <p>Podés ver, corregir y borrar tus datos desde <Link to="/mi-cuenta">Mi cuenta</Link>: <b>Descargar mis datos</b> te da un archivo con todo lo que guardamos de vos, ahí mismo corregís tu nombre y teléfono, y <b>Eliminar mi cuenta</b> borra tus datos personales. Para cualquier otro pedido, escribinos.</p>
      <p className="small">El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley Nº 25.326. La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley Nº 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.</p>
    </article>
  )
}
