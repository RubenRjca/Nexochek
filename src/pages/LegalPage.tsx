import { useEffect } from 'react';
import { ArrowLeft, FileText, ShieldCheck, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { usePwa } from '../context/PwaContext';

export default function LegalPage() {
  const { pathname } = useLocation();
  const { isStandalone } = usePwa();
  const privacy = pathname === '/privacidad';
  const title = privacy ? 'Política de privacidad' : 'Términos de servicio';

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} | NexoCheck`;
    return () => { document.title = previousTitle; };
  }, [title]);

  return <div className={`legal-page${isStandalone ? ' legal-page--app' : ''}`}>
    <header className="legal-header">
      {isStandalone
        ? <div className="legal-app-label"><ShieldCheck size={16} /><span>NexoCheck · Información</span></div>
        : <Brand />}
      {isStandalone
        ? <Link to="/login" replace className="legal-back legal-app-close" aria-label="Cerrar y volver al inicio de sesión"><X size={16} /><span>Cerrar y volver a iniciar sesión</span></Link>
        : <Link to="/" className="legal-back"><ArrowLeft size={15} /> Volver al inicio</Link>}
    </header>
    <main className="legal-content">
      <div className="legal-icon">{privacy ? <ShieldCheck size={23} /> : <FileText size={23} />}</div>
      <span className="eyebrow eyebrow-on-light">NexoCheck · Información</span>
      <h1>{title}</h1>
      <p className="legal-lead">{privacy
        ? 'Aquí explicamos qué información usa NexoCheck, para qué sirve y cómo se presenta. No usamos GPS, no accedemos a cuentas financieras externas y no publicamos tu correo.'
        : 'NexoCheck te ayuda a ordenar ingresos, gastos, comisiones y metas. Estos términos describen el alcance real del servicio, la prueba gratuita, los Pases y las reseñas.'}</p>
      <div className="legal-updated">Última actualización: 4 de diciembre de 2026</div>

      {privacy ? <>
        <section><h2>1. Información de cuenta y registros</h2><p>Al crear una cuenta proporcionas los datos de perfil que solicita el registro, como nombre y correo electrónico; puedes agregar una foto. También puedes elegir país y moneda, y guardar ingresos, propinas, gastos, comisiones, kilómetros, notas, plataformas, metas y preferencias. En modo de demostración, los datos se guardan en el dispositivo. En una cuenta conectada, los registros se asocian a tu perfil para conservarlos y sincronizarlos.</p></section>
        <section><h2>2. Para qué usamos la información</h2><p>La usamos para iniciar y proteger tu sesión, mostrar tus movimientos y cálculos, sincronizar los cambios, guardar preferencias, administrar el acceso de prueba o de pago y operar las funciones de la cuenta. Los cálculos son herramientas de organización: no son asesoría financiera, contable ni tributaria.</p></section>
        <section><h2>3. Prueba gratuita y control de instalación</h2><p>Para las cuentas elegibles, la prueba dura 30 días desde la primera activación confirmada por el servidor. La fecha se asocia a tu cuenta y no se reinicia al cambiar de equipo, ajustar la hora o borrar los datos del navegador. Con tu consentimiento, para limitar el uso repetido del beneficio en una misma instalación podemos conservar un identificador aleatorio y hashes de señales generales del navegador. Son aproximaciones: no equivalen a una identidad de hardware y no garantizan reconocer cada reinstalación. No usamos GPS ni cámara para este control.</p></section>
        <section><h2>4. Reseñas públicas</h2><p>Si eliges publicar una reseña con una cuenta conectada, mostramos el texto, la calificación, la fecha y un nombre de perfil abreviado (nombre y, si está disponible, inicial del apellido) junto con la indicación de que pertenece a una cuenta registrada. No mostramos tu correo completo ni tu identificador de cuenta. Las reseñas se validan para reducir insultos, datos de contacto y contenido no pertinente. No incluyas información personal o sensible.</p></section>
        <section><h2>5. Ubicación, bancos y datos de pago</h2><p>NexoCheck no rastrea tu ubicación por GPS, no sigue tus viajes y no se conecta a tus bancos ni a tus cuentas de otras aplicaciones. La sugerencia de país puede basarse en una zona horaria o región aproximada de conexión y siempre puedes cambiarla. Al crear una orden de pago conservamos la información necesaria para asociarla a tu cuenta y confirmar su estado; para ciertos métodos solo se guardan datos parciales, como los últimos cuatro dígitos de un teléfono. Los datos de tarjeta se introducen en el sitio seguro que corresponda, no en los registros de NexoCheck.</p></section>
        <section><h2>6. Prestadores y conservación</h2><p>Para ofrecer el servicio utilizamos prestadores de alojamiento, autenticación, almacenamiento, sincronización y procesamiento de pagos. Solo se usan en la medida necesaria para operar la cuenta. Conservamos los datos mientras sean necesarios para mantener tus registros, proteger el acceso, cumplir las obligaciones aplicables y resolver órdenes o consultas. El modo de demostración depende del almacenamiento local del navegador y puede perderse al borrar sus datos.</p></section>
        <section><h2>7. Tus opciones</h2><p>Puedes revisar y exportar tus movimientos desde Ajustes, modificar los datos de perfil disponibles y cerrar las sesiones activas. El Centro de ayuda de la app ofrece respuestas a preguntas frecuentes. Al iniciar sesión en otro equipo se cierra la sesión activa anterior. Los cambios hechos sin conexión esperan a que vuelva internet para sincronizarse.</p></section>
      </> : <>
        <section><h2>1. Qué ofrece NexoCheck</h2><p>La app permite registrar y consultar manualmente ingresos, propinas, gastos, comisiones, kilómetros, notas y metas. El teclado numérico y el dictado por voz en navegadores compatibles facilitan completar el formulario; el dictado no guarda automáticamente. Debes revisar y confirmar cada movimiento. NexoCheck no captura carreras desde otras apps, no accede a cuentas financieras y no usa GPS para seguirte.</p></section>
        <section><h2>2. Cuenta y uso responsable</h2><p>Debes usar una cuenta propia, mantener segura tu contraseña y proporcionar datos de perfil válidos. No introduzcas credenciales de bancos ni de otras aplicaciones. Cada cuenta permite una sesión activa: al entrar desde otro equipo, puede cerrarse la sesión anterior y registrarse el nuevo equipo como activo. No intentes acceder a datos de otras personas ni interferir con el servicio.</p></section>
        <section><h2>3. Prueba gratuita de 30 días</h2><p>Las cuentas que cumplan las condiciones pueden recibir 30 días de prueba. El plazo comienza cuando el servidor confirma la primera activación y queda asociado a la cuenta; también puede limitarse el inicio de otra prueba en una instalación previamente asociada. Cambiar de equipo, borrar datos o ajustar la hora no reinicia el periodo. La elegibilidad se verifica al iniciar sesión y puede no estar disponible si ese beneficio ya se utilizó. Los controles basados en señales de instalación se describen en la Política de privacidad.</p></section>
        <section><h2>4. Pases, precios y vencimiento</h2><p>Al 4 de diciembre de 2026, la oferta publicada es: Inicio, 30 días por USD 2; En ruta, 90 días por USD 5; y A tu ritmo, 365 días por USD 15. El catálogo de NexoCheck muestra la oferta vigente; los métodos y el total local pueden variar según el país y se muestran antes de crear una orden. Cada Pase se gestiona mediante una orden individual y se activa cuando se confirma el pago; no se genera un cobro recurrente automático. Para renovar o ampliar el acceso se requiere una nueva orden confirmada. Cuando vence la prueba o el Pase, el acceso operativo se pausa hasta activar otro; la cuenta y sus registros permanecen asociados al usuario.</p></section>
        <section><h2>5. Registros, conexión y respaldos</h2><p>Tú decides qué anotar y eres responsable de que la información sea correcta. Los cálculos de ganancia libre reflejan los ingresos, propinas, gastos, comisiones y costos por kilómetro que configures. Con una sesión ya iniciada, los movimientos pueden guardarse localmente sin señal y sincronizarse al recuperar conexión. Se necesita internet para iniciar sesión, validar el acceso y sincronizar; puedes exportar un respaldo desde Ajustes. Los datos de demostración dependen del dispositivo y el navegador.</p></section>
        <section><h2>6. Reseñas de clientes</h2><p>Solo una cuenta registrada y conectada puede publicar una reseña. Se admite una reseña por cuenta, de 20 a 500 caracteres y con calificación de una a cinco estrellas. La interfaz y el servidor rechazan groserías, insultos, enlaces, datos de contacto y contenido que no cumpla las reglas. Al publicar, aceptas que se muestre tu opinión, calificación, fecha y nombre de perfil abreviado; el correo completo no se publica. No incluyas información de terceros ni datos sensibles.</p></section>
        <section><h2>7. Alcance y disponibilidad</h2><p>NexoCheck no es un banco y no sustituye asesoría profesional ni comprobantes oficiales. Las metas y resúmenes son herramientas de referencia basadas en los datos ingresados. Algunas funciones requieren un dispositivo o navegador compatible y pueden cambiar para mantener o mejorar el servicio. El acceso, la elegibilidad de prueba y el vencimiento se validan con la información de la cuenta.</p></section>
      </>}

    </main>
    {!isStandalone && <footer className="legal-footer">© NexoCheck · <Link to="/privacidad">Privacidad</Link> · <Link to="/terminos">Términos</Link></footer>}
  </div>;
}
