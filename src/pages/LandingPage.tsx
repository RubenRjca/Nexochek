import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Check,
  ChevronDown,
  CircleDollarSign,
  Compass,
  Globe2,
  HeartHandshake,
  Keyboard,
  LockKeyhole,
  Mic,
  MousePointer2,
  Play,
  ShieldCheck,
  Sparkles,
  Target,
  TimerReset,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { CustomerReviewsSection } from '../components/CustomerReviewsSection';
import { PublicHeader } from '../components/PublicHeader';
import { SecuritySeal } from '../components/SecuritySeal';
import { useAuth } from '../context/AuthContext';
import { COUNTRIES, FREE_TRIAL_DAYS, plans, REFERRAL_BONUS_DAYS } from '../data/defaults';
import { formatUsd } from '../lib/format';
import { supabase } from '../lib/supabase';

type LandingPlan = {
  id: string;
  name: string;
  duration: string;
  price: number;
  description: string;
  featured: boolean;
  unit: string;
};

const initialPlans: LandingPlan[] = plans.map((plan) => ({ ...plan }));
const promotionalVideoSrc = '/media/nexocheck-promo.mp4?v=750520d8c3b2';
const planNextPath = '/app/activate#paquetes';
const planSignupPath = `/registro?next=${encodeURIComponent(planNextPath)}`;

const faq = [
  {
    q: '¿Cómo registro un movimiento rápido?',
    a: 'Puedes usar el teclado numérico o dictar una frase en un navegador compatible. El dictado solo prellena el formulario: revisas los datos y tocas Guardar. NexoCheck no guarda un movimiento por el solo hecho de escucharte.',
  },
  {
    q: '¿Qué significa ganancia libre?',
    a: 'Es una vista del dinero que te queda: ingresos y propinas menos gastos y comisiones que registras. Si configuras un costo por kilómetro, también se incluye en el desglose. Tú decides qué datos agregar.',
  },
  {
    q: '¿Puedo usarla sin conexión?',
    a: 'Con la sesión ya iniciada, puedes registrar movimientos sin señal. Se guardan localmente y quedan pendientes de sincronización hasta que vuelva internet. Para iniciar sesión, validar el acceso o sincronizar con tu cuenta sí necesitas conexión.',
  },
  {
    q: '¿Qué metas y avisos puedo configurar?',
    a: 'Puedes definir metas diarias y semanales, ajustar el ciclo de la semana, crear recordatorios y elegir si quieres un sonido de confirmación al guardar. Los avisos y preferencias se controlan desde la app.',
  },
  {
    q: '¿NexoCheck usa GPS o se conecta a mis cuentas financieras?',
    a: 'No. NexoCheck no rastrea viajes por GPS, no se conecta a tus bancos ni necesita las claves de otras aplicaciones. Registras tú la información que quieres organizar.',
  },
  {
    q: '¿Cómo funciona la prueba gratuita de 30 días?',
    a: `Las cuentas elegibles pueden recibir ${FREE_TRIAL_DAYS} días desde la primera activación que confirma el servidor. El beneficio está vinculado a la cuenta y limitado por instalación; cambiar de equipo o borrar datos no reinicia el plazo. La disponibilidad se confirma al iniciar sesión.`,
  },
  {
    q: '¿Qué pasa cuando termina la prueba o vence un Pase?',
    a: 'El acceso al espacio operativo se pausa hasta que se confirme un nuevo Pase. El vencimiento se calcula en el servidor; puedes consultar los paquetes y métodos de pago vigentes antes de crear una orden. Tus registros siguen asociados a tu cuenta.',
  },
  {
    q: '¿En qué países y monedas está disponible?',
    a: 'La configuración inicial contempla Venezuela (VES), Colombia (COP) y Perú (PEN). También puedes trabajar en USD y editar la tasa de referencia. Las formas de pago disponibles dependen del país y se muestran antes de crear una orden.',
  },
];

const highlights = [
  {
    icon: Keyboard,
    title: 'Registra y confirma',
    text: 'Teclado numérico y dictado por voz en navegadores compatibles. Revisa cada dato y guarda cuando tú decidas.',
  },
  {
    icon: CircleDollarSign,
    title: 'Entiende tu ganancia libre',
    text: 'Consulta ingresos, propinas, gastos, comisiones y el costo por kilómetro si lo configuras.',
  },
  {
    icon: Target,
    title: 'Ponle rumbo a la jornada',
    text: 'Define metas diarias y semanales y ajusta el ciclo de semana a tu manera.',
  },
  {
    icon: Bell,
    title: 'Elige tus avisos',
    text: 'Configura recordatorios y un sonido opcional de confirmación al registrar.',
  },
];

const comparisonRows = [
  { feature: 'Registro por teclado y dictado en navegador compatible', nexocheck: 'Revisas y guardas tú', manual: 'Anotación libre' },
  { feature: 'Ganancia libre con desglose de gastos y comisiones', nexocheck: 'Calculada con tus datos', manual: 'Cálculo por separado' },
  { feature: 'Metas diarias y semanales', nexocheck: 'Progreso en la app', manual: 'Seguimiento manual' },
  { feature: 'Trabajo sin señal', nexocheck: 'Guarda local y sincroniza al volver internet', manual: 'Depende de tus notas' },
  { feature: 'Avisos y sonido de confirmación', nexocheck: 'Preferencias configurables', manual: 'No incluidos' },
  { feature: 'GPS o acceso a cuentas bancarias', nexocheck: 'No los usa', manual: 'No aplica' },
];

function planActionPath(user: ReturnType<typeof useAuth>['user'], sessionStatus: string) {
  if (user && !user.isDemo && sessionStatus === 'active') return planNextPath;
  if (user?.isDemo || sessionStatus === 'replaced' || sessionStatus === 'error') {
    return `/login?next=${encodeURIComponent(planNextPath)}`;
  }
  return planSignupPath;
}

export default function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [availablePlans, setAvailablePlans] = useState(initialPlans);
  const { user, sessionStatus } = useAuth();
  const packagePath = planActionPath(user, sessionStatus);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'NexoCheck | Tu jornada, en números claros';
    return () => { document.title = previousTitle; };
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;

    const loadPlans = async () => {
      const { data, error } = await client
        .from('plan_catalog')
        .select('id,name,duration_days,price_usd,description,sort_order')
        .eq('is_active', true)
        .order('sort_order');
      if (!active || error || !Array.isArray(data)) return;
      if (!data.length) {
        setAvailablePlans([]);
        return;
      }

      const configuredPlans = data.map((row) => {
        const durationDays = Number(row.duration_days);
        const price = Number(row.price_usd);
        if (!Number.isFinite(durationDays) || durationDays <= 0 || !Number.isFinite(price) || price < 0) return null;
        const unit = durationDays === 30 ? 'por 30 días' : durationDays === 90 ? 'por 90 días' : durationDays === 365 ? 'por 365 días' : `por ${durationDays} días`;
        const description = String(row.description || 'Acceso completo a NexoCheck.').replace(/nexochek/gi, 'NexoCheck');
        return {
          id: String(row.id),
          name: String(row.name || 'Pase'),
          duration: `${durationDays} días`,
          price,
          description,
          featured: String(row.id) === 'route',
          unit,
        };
      }).filter((plan): plan is LandingPlan => plan !== null);
      if (active) setAvailablePlans(configuredPlans);
    };

    void loadPlans();
    return () => { active = false; };
  }, []);

  return (
    <div className="public-site protected-copy">
      <PublicHeader />
      <main>
        <section className="landing-hero">
          <div className="hero-glow hero-glow-blue" />
          <div className="hero-glow hero-glow-red" />
          <div className="hero-grid landing-container">
            <div className="hero-copy">
              <div className="hero-kicker"><span className="kicker-spark"><Sparkles size={13} /></span> CONTROL REAL PARA TRABAJAR EN MOVIMIENTO <span className="kicker-line" /></div>
              <h1>Tu jornada,<br /><span>en números</span><br /><span className="headline-gradient">claros.</span></h1>
              <p className="hero-description">Registra ingresos y gastos en segundos. Revisa cuánto te queda después de comisiones y costos, sin dejar de llevar el control de cada movimiento.</p>
              <div className="hero-actions">
                <Link className="button button-primary button-large" to="/registro">Prueba NexoCheck gratis <ArrowRight size={16} /></Link>
                <a className="hero-text-link" href="#como-funciona"><span className="play-button"><Play size={12} fill="currentColor" /></span> Mira cómo funciona</a>
              </div>
              <div className="hero-trial-note"><TimerReset size={14} /> Hasta {FREE_TRIAL_DAYS} días gratis para cuentas elegibles · sin cobro al registrarte</div>
              <div className="hero-proof hero-proof-honest">
                <span className="hero-proof-icon"><ShieldCheck size={17} /></span>
                <div><strong>Sin GPS ni acceso a tus bancos</strong><span>Tú decides qué anotar y cuándo guardarlo.</span></div>
                <span className="proof-divider" />
                <span className="proof-country"><Globe2 size={14} /> VE · CO · PE</span>
              </div>
            </div>
            <div className="hero-art-wrap" aria-label="Ilustración de un resumen de jornada de NexoCheck">
              <div className="hero-orbit orbit-one" />
              <div className="hero-orbit orbit-two" />
              <div className="hero-logo-aura"><img src="/assets/nexochek-mark-512.png" alt="" draggable={false} /></div>
              <div className="hero-floating-chip chip-top">
                <span className="chip-icon chip-mint"><Zap size={15} /></span>
                <span><small>Registro rápido</small><strong>Tú revisas y guardas</strong></span>
                <BadgeCheck size={16} className="chip-check" />
              </div>
              <div className="hero-mini-card">
                <div className="mini-card-top"><span className="mini-eyebrow">RESUMEN DE JORNADA</span><span className="mini-live"><span /> vista ilustrativa</span></div>
                <div className="mini-card-middle">
                  <div><span>Ganancia libre</span><strong>Con desglose real</strong></div>
                  <div className="mini-chart" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
                </div>
                <div className="mini-card-bottom"><span><span className="legend-dot legend-indigo" /> Ingresos</span><span><span className="legend-dot legend-coral" /> Gastos</span><span><span className="legend-dot legend-green" /> Ganancia</span></div>
              </div>
              <div className="hero-floating-chip chip-bottom">
                <span className="chip-icon chip-coral"><ShieldCheck size={15} /></span>
                <span><small>Privacidad primero</small><strong>Sin GPS ni banca conectada</strong></span>
                <Check size={16} className="chip-check" />
              </div>
              <div className="hero-art-caption"><span className="caption-line" /> Una vista ilustrativa, no datos de clientes</div>
            </div>
          </div>
          <div className="hero-base landing-container"><span><ShieldCheck size={15} /> Tus datos, bajo tu control</span><span className="hero-base-line" /><span>Dictado con confirmación · nada se guarda automáticamente</span></div>
        </section>

        <section className="feature-ribbon" aria-label="Resumen de funciones">
          <div className="landing-container feature-ribbon-inner">
            <span><Keyboard size={17} /> Teclado numérico</span>
            <span><Mic size={17} /> Dictado revisable</span>
            <span><TrendingUp size={17} /> Ganancia libre real</span>
            <span><TimerReset size={17} /> 30 días gratis*</span>
          </div>
        </section>

        <section className="section section-benefits" id="beneficios">
          <div className="landing-container">
            <div className="section-heading centered">
              <span className="eyebrow eyebrow-on-light">LO QUE SÍ HACE NEXOCHECK</span>
              <h2>Menos cuentas en la cabeza.<br /><span>Más control en tus manos.</span></h2>
              <p>Funciones concretas para registrar, entender y planificar tu jornada.</p>
            </div>
            <div className="benefit-grid">
              {highlights.map(({ icon: Icon, title, text }, index) => <article className={`benefit-card benefit-card-${(index % 3) + 1}`} key={title}>
                <div className="benefit-icon"><Icon size={20} /></div>
                <span className="benefit-number">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
                <div className="benefit-line" />
              </article>)}
            </div>
            <div className="benefit-detail-strip">
              <div><span className="benefit-detail-icon"><Compass size={17} /></span><span><strong>Sincronización cuando vuelve internet</strong><small>Los cambios sin conexión quedan pendientes hasta poder subirlos.</small></span></div>
              <div><span className="benefit-detail-icon"><LockKeyhole size={17} /></span><span><strong>Sin cuentas financieras conectadas</strong><small>No pedimos claves bancarias ni registramos tu ubicación por GPS.</small></span></div>
            </div>
          </div>
        </section>

        <section className="section comparison-section" id="comparativa">
          <div className="landing-container">
            <div className="comparison-heading">
              <div><span className="eyebrow eyebrow-on-light">UNA COMPARACIÓN ÚTIL</span><h2>Frente a llevar<br /><span>apuntes por separado.</span></h2></div>
              <p>No comparamos marcas ni prometemos automatizaciones. Estas son las diferencias prácticas entre un registro manual disperso y usar NexoCheck.</p>
            </div>
            <div className="comparison-table-wrap"><table className="comparison-table">
              <thead><tr><th scope="col">Lo que necesitas</th><th scope="col"><span className="comparison-brand-mark">NexoCheck</span></th><th scope="col">Apuntes manuales</th></tr></thead>
              <tbody>{comparisonRows.map((row) => <tr key={row.feature}><th scope="row">{row.feature}</th><td><span className="comparison-included"><Check size={14} />{row.nexocheck}</span></td><td>{row.manual}</td></tr>)}</tbody>
            </table></div>
            <p className="comparison-disclaimer">El resultado depende de los datos que registres. Otras aplicaciones tienen funciones y condiciones distintas; revisa cada oferta antes de elegir.</p>
          </div>
        </section>

        <section className="section how-section" id="como-funciona">
          <div className="landing-container promo-video-feature">
            <div className="promo-video-copy">
              <span className="eyebrow eyebrow-on-light">CONOCE NEXOCHECK</span>
              <h2 id="promo-video-title">Mira cómo funciona <span>NexoCheck.</span></h2>
              <p>Un recorrido breve para descubrir cómo organizar ingresos, gastos y resultados de tu jornada.</p>
              <span className="promo-video-duration"><Play size={13} fill="currentColor" /> 18 segundos · tú decides cuándo reproducir</span>
            </div>
            <div className="promo-video-frame">
              <video width={640} height={360} controls playsInline preload="metadata" aria-label="Video promocional de NexoCheck">
                <source src={promotionalVideoSrc} type="video/mp4" />
                Tu navegador no puede reproducir el video. <a href={promotionalVideoSrc}>Abre aquí el video de NexoCheck.</a>
              </video>
            </div>
          </div>
          <div className="landing-container how-grid">
            <div className="how-copy">
              <span className="eyebrow eyebrow-on-light">FÁCIL DESDE EL PRIMER DÍA</span>
              <h3>De cada movimiento<br /><span>a una jornada clara.</span></h3>
              <p>NexoCheck organiza lo que tú decides registrar. El dictado solo llena el formulario; revisas el monto y los detalles antes de guardar.</p>
              <Link className="button button-dark button-large" to="/registro">Crear una cuenta <ArrowRight size={16} /></Link>
              <div className="how-note"><LockKeyhole size={15} /> Tus registros se mantienen en tu espacio privado.</div>
            </div>
            <div className="steps-card">
              <div className="steps-heading"><span>ASÍ FUNCIONA</span><span className="steps-illustration"><MousePointer2 size={15} /></span></div>
              <div className="step-row"><span className="step-index">01</span><div className="step-icon"><Wallet size={18} /></div><div><strong>Anota el ingreso o gasto</strong><p>Usa las teclas o dicta una frase compatible.</p></div><Check size={16} className="step-check" /></div>
              <div className="step-connector" />
              <div className="step-row"><span className="step-index">02</span><div className="step-icon step-icon-orange"><Mic size={18} /></div><div><strong>Revisa antes de guardar</strong><p>Confirma y corrige los datos en el formulario.</p></div><Check size={16} className="step-check" /></div>
              <div className="step-connector" />
              <div className="step-row"><span className="step-index">03</span><div className="step-icon step-icon-green"><CircleDollarSign size={18} /></div><div><strong>Consulta tu ganancia libre</strong><p>Mira el desglose y el avance de tus metas.</p></div><Check size={16} className="step-check" /></div>
              <div className="steps-footnote"><span className="steps-spark"><Sparkles size={13} /></span> Tus datos solo se guardan cuando confirmas.</div>
            </div>
          </div>
        </section>

        <section className="countries-section" id="paises">
          <div className="landing-container countries-inner">
            <div className="countries-copy"><span className="eyebrow">HECHA PARA TU DÍA A DÍA</span><h2>Tres países.<br /><span>Una misma claridad.</span></h2><p>Elige la moneda local, trabaja en USD si te conviene y ajusta tu tasa de referencia.</p><Link className="light-link" to="/registro">Configurar mi país <ArrowRight size={15} /></Link></div>
            <div className="country-cards">{(Object.entries(COUNTRIES) as [keyof typeof COUNTRIES, typeof COUNTRIES['VE']][]).map(([code, country], index) => <article className={`country-card country-card-${index + 1}`} key={code}>
              <div className="country-card-top"><span className="country-flag">{country.flag}</span><span className="country-code">{code}</span></div><h3>{country.label}</h3><div className="country-currency">{country.currency}<span>{country.currencyName}</span></div><div className="country-card-rule" /><div className="country-foot"><span>Moneda local · USD opcional</span><span className="country-check"><Check size={12} /></span></div>
            </article>)}</div>
          </div>
        </section>

        <section className="section plans-section" id="planes">
          <div className="landing-container">
            <div className="plans-heading">
              <div><span className="eyebrow eyebrow-on-light">PAQUETES VIGENTES</span><h2>Elige tu <span>ritmo.</span></h2><p>Importes en USD. El método y total local, si aplica, se muestran antes de pagar.</p></div>
              <div className="plans-config-note"><span className="plans-note-dot" />Prueba de 30 días para cuentas elegibles</div>
            </div>
            <div className="plan-grid">{availablePlans.length ? availablePlans.map((plan) => <article className={`plan-card${plan.featured ? ' plan-featured' : ''}`} key={plan.id}>
              {plan.featured && <div className="plan-popular"><Sparkles size={12} /> PASE DESTACADO</div>}
              <div className="plan-topline"><span className="plan-duration">{plan.duration}</span><span className="plan-status"><Check size={12} /> acceso completo</span></div>
              <h3>{plan.name}</h3><p className="plan-description">{plan.description}</p>
              <div className="plan-price"><span>{formatUsd(plan.price)}</span><small>USD <i>/</i> {plan.unit}</small></div>
              <ul>{['Hoy, Semana e Historial', 'Ganancia libre y desglose', 'Metas y avisos configurables', 'Acceso por el plazo contratado'].map((item) => <li key={item}><Check size={14} />{item}</li>)}</ul>
              <Link className={`button ${plan.featured ? 'button-primary' : 'button-plan'}`} to={packagePath}>{user && !user.isDemo && sessionStatus === 'active' ? `Elegir ${plan.name}` : `Ver ${plan.name}`}<ArrowRight size={15} /></Link>
              <span className="plan-availability">Prueba gratis una vez para cuentas elegibles · consulta condiciones</span>
            </article>) : <div className="plans-unavailable">Los paquetes no están disponibles por ahora. Vuelve a consultar esta página más tarde.</div>}</div>
            <div className="referral-banner"><div className="referral-mark"><HeartHandshake size={22} /></div><div><strong>Comparte NexoCheck, si te sirve.</strong><span>La cuenta que invita puede recibir {REFERRAL_BONUS_DAYS} días cuando la persona invitada complete la actividad válida; no aplica entre cuentas de una misma instalación.</span></div><Link to="/registro">Conocer referidos <ArrowRight size={15} /></Link></div>
            <p className="pricing-footnote">La prueba empieza cuando el servidor confirma la elegibilidad y la activación. Cada Pase requiere una orden y se habilita al confirmarse el pago; al vencer, tendrás que activar otro para continuar.</p>
          </div>
        </section>

        <section className="faq-section" id="preguntas">
          <div className="landing-container faq-grid">
            <div className="faq-intro"><span className="eyebrow">PREGUNTAS FRECUENTES</span><h2>Respuestas<br /><span>sin rodeos.</span></h2><p>Información clara para que decidas si NexoCheck encaja con tu jornada.</p><Link className="light-link" to="/privacidad">Lee privacidad y términos <ArrowRight size={15} /></Link></div>
            <div className="faq-list">{faq.map((item, index) => <article className={`faq-item${openFaq === index ? ' faq-open' : ''}`} key={item.q}>
              <button className="faq-question" type="button" onClick={() => setOpenFaq(openFaq === index ? null : index)} aria-expanded={openFaq === index}><span className="faq-count">{String(index + 1).padStart(2, '0')}</span><span>{item.q}</span><ChevronDown size={17} /></button>
              {openFaq === index && <p className="faq-answer">{item.a}</p>}
            </article>)}</div>
          </div>
        </section>

        <section className="closing-section"><div className="landing-container closing-inner"><div className="closing-icon"><img src="/assets/nexochek-mark-512.png" alt="" draggable={false} /></div><div><span className="eyebrow">EMPIEZA CUANDO QUIERAS</span><h2>Que tus números acompañen tu esfuerzo.</h2><p>Prueba NexoCheck gratis si tu cuenta cumple las condiciones.</p></div><Link className="button button-primary button-large" to="/registro">Crear cuenta <ArrowRight size={17} /></Link></div></section>

        <CustomerReviewsSection />
      </main>
      <footer className="public-footer">
        <div className="landing-container footer-top">
          <div className="footer-brand"><Link className="brand-lockup protected-copy" to="/"><span className="brand-mark"><img src="/assets/nexochek-mark-512.png" alt="" draggable={false} /></span><span className="brand-wordmark brand-name">NexoCheck</span></Link><p>Tu jornada, en números claros.</p></div>
          <div className="footer-links">
            <div><strong>Explora</strong><a href="#beneficios">Funciones</a><a href="#comparativa">Comparativa</a><a href="#planes">Paquetes</a><a href="#resenas">Reseñas</a></div>
            <div><strong>Tu cuenta</strong><Link to="/login">Iniciar sesión</Link><Link to="/registro">Crear cuenta</Link></div>
            <div><strong>Información</strong><Link to="/privacidad">Privacidad</Link><Link to="/terminos">Términos</Link><a href="#paises">Países y monedas</a></div>
          </div>
        </div>
        <div className="landing-container footer-security"><SecuritySeal /></div>
        <div className="landing-container footer-bottom"><span>© {new Date().getFullYear()} NexoCheck. El camino es tuyo.</span><span><LockKeyhole size={13} /> Diseñada con privacidad desde el inicio</span></div>
      </footer>
    </div>
  );
}
