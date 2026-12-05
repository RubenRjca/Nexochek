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
        <section><h2>3. Prueba gratis de 30 días</h2><p>Para limitar la prueba a un periodo por instalación, Nexochek guarda un identificador aleatorio y una señal general del navegador, convertida en hash antes de enviarse. Supabase guarda el identificador, esos hashes y el registro de tu consentimiento. Es una señal aproximada: no identifica el equipo con certeza y puede cambiar si borras los datos del navegador o modificas el dispositivo. No usamos GPS para esta comprobación.</p></section>
        <section><h2>4. Ubicación y privacidad</h2><p>Nexochek no rastrea tu ubicación por GPS ni sigue tus viajes. Para sugerir un país al registrarte puede usar la zona horaria o la región aproximada de la conexión; la sugerencia es editable. Nexochek no vende tu información personal ni la comparte para publicidad. No guardes en las notas información sensible que no necesites.</p></section>
        <section><h2>5. Dónde se guarda y quién presta el servicio</h2><p>Las cuentas y la sincronización usan Supabase; el sitio se aloja en Vercel. Si está activada la comprobación contra bots, Cloudflare Turnstile procesa la verificación. Si compras un Pase, Nexochek guarda la orden, el monto, su estado y la referencia de pago; para Pago Móvil solo conserva los últimos cuatro dígitos del teléfono. Los datos de tarjeta se ingresan en la página segura del proveedor de pago, no en Nexochek. En modo demo, los registros se guardan solo en este dispositivo.</p></section>
        <section><h2>6. Tu control y conservación</h2><p>Puedes descargar una copia de tus registros desde Ajustes. Puedes solicitar al equipo de Nexochek acceso, corrección o eliminación de la información asociada a tu cuenta. El identificador y los hashes de la prueba pueden conservarse mientras hagan falta para evitar que el mismo navegador vuelva a iniciar otra prueba; no son una identificación de hardware.</p></section>
      </> : <>
        <section><h2>1. Qué ofrece Nexochek</h2><p>La app te permite anotar y revisar lo que ganas y gastas durante viajes, entregas, otros trabajos o tu vida diaria. Tú decides qué información registrar; Nexochek no se conecta a otras apps para capturar viajes automáticamente ni reemplaza tus comprobantes o registros oficiales.</p></section>
        <section><h2>2. Prueba gratis y planes</h2><p>Las cuentas elegibles pueden recibir una prueba gratis de 30 días. El plazo empieza cuando el servidor activa por primera vez tu acceso; si una cuenta o instalación ya tiene una prueba, se conserva su fecha original aunque cambies de cuenta. Nexochek usa un identificador aleatorio y una señal general del navegador para intentar evitar que se reinicie el plazo. Es una comprobación aproximada, no una identificación segura del equipo. Al terminar, para seguir usando el espacio operativo necesitas un Pase Pago. Los planes, precios y formas de pago disponibles se muestran en la app y pueden variar según el país. Un Pase se activa cuando el servidor confirma el pago.</p></section>
        <section><h2>3. Tus registros y ajustes</h2><p>Puedes guardar ingresos, propinas, gastos, comisiones, kilómetros, notas, plataformas de trabajo y metas. También puedes ajustar país, moneda, tasas de referencia, categorías y preferencias de la app. Tú eres responsable de que los datos que anotes sean correctos. En modo demo se guardan en este dispositivo; con una cuenta se vinculan a tu perfil para sincronizarse.</p></section>
        <section><h2>4. Cuenta y uso</h2><p>Cuida tu contraseña y no la compartas. No ingreses contraseñas de otras aplicaciones en Nexochek. Cada cuenta puede tener una sola sesión activa a la vez. Usa el servicio de manera legal y no intentes acceder a la información de otras personas ni interferir con la app.</p></section>
        <section><h2>5. Lo que Nexochek no hace</h2><p>Nexochek no es un banco, no ofrece asesoría financiera o tributaria, no rastrea viajes por GPS y no vende información personal. Sus resúmenes sirven para ayudarte a organizarte; no sustituyen consejos profesionales ni registros que debas presentar a una autoridad.</p></section>
        <section><h2>6. Disponibilidad y cambios</h2><p>Seguimos mejorando Nexochek y algunas funciones pueden cambiar o no estar disponibles temporalmente. Los datos del modo demo dependen del navegador y pueden perderse si borras sus datos. Los registros de una cuenta conectada se guardan asociados a tu perfil.</p></section>
      </>}

    </main>
    {!isStandalone && <footer className="legal-footer">© Nexochek · <Link to="/privacidad">Privacidad</Link> · <Link to="/terminos">Términos</Link></footer>}
  </div>;
}
