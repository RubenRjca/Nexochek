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
    document.title = `${title} | Nexochek`;
    return () => { document.title = previousTitle; };
  }, [title]);

  return <div className={`legal-page${isStandalone ? ' legal-page--app' : ''}`}>
    <header className="legal-header">
      {isStandalone
        ? <div className="legal-app-label"><ShieldCheck size={16} /><span>NEXOCHEK · INFORMACIÓN</span></div>
        : <Brand />}
      {isStandalone
        ? <Link to="/login" replace className="legal-back legal-app-close" aria-label="Cerrar y volver al inicio de sesión"><X size={16} /><span>Cerrar y volver a iniciar sesión</span></Link>
        : <Link to="/" className="legal-back"><ArrowLeft size={15} /> Volver al inicio</Link>}
    </header>
    <main className="legal-content">
      <div className="legal-icon">{privacy ? <ShieldCheck size={23} /> : <FileText size={23} />}</div>
      <span className="eyebrow eyebrow-on-light">NEXOCHEK · INFORMACIÓN</span>
      <h1>{title}</h1>
      <p className="legal-lead">{privacy
        ? 'Te explicamos qué información usa Nexochek, para qué sirve y cómo la cuidamos. En pocas palabras: tus registros son tuyos, no usamos GPS y no vendemos tu información personal.'
        : 'Nexochek ayuda a conductores, repartidores y cualquier persona a ordenar sus ingresos, gastos y metas. Aquí resumimos cómo funciona el servicio y qué puedes esperar.'}</p>
      <div className="legal-updated">Última actualización: 4 de diciembre de 2026</div>

      {privacy ? <>
        <section><h2>1. La información que guardas</h2><p>Al crear una cuenta compartes datos como tu nombre y correo; puedes añadir una foto de perfil. También eliges país y moneda, y guardas ingresos, propinas, gastos, comisiones, kilómetros, notas, plataformas de trabajo, metas y preferencias. Solo se guardan los registros y ajustes que necesitas para usar la app. En modo demo, los datos quedan en el dispositivo; con una cuenta, se asocian a tu perfil y se sincronizan para que puedas consultarlos.</p></section>
        <section><h2>2. Para qué la usamos</h2><p>Usamos tus datos para mostrar tus registros y resúmenes, guardar tus ajustes, mantener tu cuenta segura y administrar el acceso al servicio. Los cálculos son una ayuda para organizarte: no son asesoría financiera, contable ni tributaria.</p></section>
        <section><h2>3. Prueba gratis de 30 días y seguridad de cuenta</h2><p>El reloj de prueba comienza cuando NexoCheck activa por primera vez la prueba de tu cuenta y se calcula con la hora del servidor; cambiar de equipo, la hora local o borrar datos del navegador no reinicia los días asociados a esa cuenta. Para limitar nuevas cuentas que intenten repetir el beneficio en una misma instalación, NexoCheck puede guardar un identificador aleatorio y hashes de señales generales del navegador, únicamente con tu consentimiento. Son señales aproximadas, no identifican el equipo con certeza y no equivalen a una huella de hardware. No usamos GPS ni cámara para esta comprobación.</p></section>
        <section><h2>4. Ubicación y privacidad</h2><p>NexoCheck no rastrea tu ubicación por GPS ni sigue tus viajes. Para sugerir un país al registrarte puede usar la zona horaria o la región aproximada de la conexión; la sugerencia es editable. NexoCheck no vende tu información personal ni la comparte para publicidad. No guardes en las notas información sensible que no necesites.</p></section>
        <section><h2>5. Dónde se guarda y quién presta el servicio</h2><p>NexoCheck gestiona las cuentas, registra la instalación asociada a la sesión activa y sincroniza tus datos en infraestructura protegida. La verificación opcional contra bots puede procesar datos técnicos mínimos para reducir registros automatizados. Si compras un Pase, NexoCheck guarda la orden, el monto, su estado y la referencia de pago; para Pago Móvil solo conserva los últimos cuatro dígitos del teléfono. Los datos de tarjeta se ingresan en la página segura del proveedor de pago, no en NexoCheck. En modo demo, los registros se guardan solo en este dispositivo.</p></section>
        <section><h2>6. Tu control y conservación</h2><p>Puedes descargar una copia de tus registros desde Ajustes y solicitar al equipo de NexoCheck acceso, corrección o eliminación de la información asociada a tu cuenta. Los identificadores aleatorios, hashes consentidos y datos de la instalación activa pueden conservarse mientras sean necesarios para administrar el beneficio de prueba y proteger tu cuenta; no identifican físicamente el equipo. Al iniciar sesión en otro dispositivo, NexoCheck registra la nueva instalación como activa y cierra el acceso de la sesión anterior.</p></section>
      </> : <>
        <section><h2>1. Qué ofrece Nexochek</h2><p>La app te permite anotar y revisar lo que ganas y gastas durante viajes, entregas, otros trabajos o tu vida diaria. Tú decides qué información registrar; Nexochek no se conecta a otras apps para capturar viajes automáticamente ni reemplaza tus comprobantes o registros oficiales.</p></section>
        <section><h2>2. Prueba gratis y planes</h2><p>Las cuentas elegibles pueden recibir una prueba gratis de 30 días. El servidor de NexoCheck fija el inicio y vencimiento asociados a la cuenta; cambiar de teléfono, PC, hora local o almacenamiento no reinicia el plazo. También se aplica un límite por instalación para evitar que otras cuentas del mismo equipo inicien un nuevo periodo, y no se aceptan dominios de correo temporales o desechables conocidos. Los identificadores y hashes usados para este control son aproximados, no identifican hardware y requieren tu consentimiento. Al terminar la prueba, el acceso operativo queda bloqueado hasta activar un paquete. Los paquetes, precios y formas de pago disponibles se muestran en la app y pueden variar según el país. Un Pase se activa cuando el servidor confirma el pago.</p></section>
        <section><h2>3. Tus registros y ajustes</h2><p>Puedes guardar ingresos, propinas, gastos, comisiones, kilómetros, notas, plataformas de trabajo y metas. También puedes ajustar país, moneda, tasas de referencia, categorías y preferencias de la app. Tú eres responsable de que los datos que anotes sean correctos. En modo demo se guardan en este dispositivo; con una cuenta se vinculan a tu perfil para sincronizarse.</p></section>
        <section><h2>4. Cuenta y uso</h2><p>Cuida tu contraseña y no la compartas. No ingreses contraseñas de otras aplicaciones en NexoCheck. Cada cuenta admite una sola sesión activa: al iniciar sesión en otro equipo, se cierra la sesión anterior y el nuevo equipo queda registrado como el activo de tu cuenta. Usa el servicio de manera legal y no intentes acceder a la información de otras personas ni interferir con la app.</p></section>
        <section><h2>5. Lo que Nexochek no hace</h2><p>Nexochek no es un banco, no ofrece asesoría financiera o tributaria, no rastrea viajes por GPS y no vende información personal. Sus resúmenes sirven para ayudarte a organizarte; no sustituyen consejos profesionales ni registros que debas presentar a una autoridad.</p></section>
        <section><h2>6. Disponibilidad y cambios</h2><p>Seguimos mejorando Nexochek y algunas funciones pueden cambiar o no estar disponibles temporalmente. Los datos del modo demo dependen del navegador y pueden perderse si borras sus datos. Los registros de una cuenta conectada se guardan asociados a tu perfil.</p></section>
      </>}

    </main>
    {!isStandalone && <footer className="legal-footer">© Nexochek · <Link to="/privacidad">Privacidad</Link> · <Link to="/terminos">Términos</Link></footer>}
  </div>;
}
