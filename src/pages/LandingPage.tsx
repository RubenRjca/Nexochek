import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, BadgeCheck, Check, ChevronDown, CircleDollarSign, Compass, Globe2, HeartHandshake, LockKeyhole, MapPin, MousePointer2, Play, ShieldCheck, Sparkles, TrendingUp, Wallet, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PublicHeader } from '../components/PublicHeader';
import { PwaInstallButton } from '../components/PwaInstallButton';
import { SecuritySeal } from '../components/SecuritySeal';
import { COUNTRIES, plans, REFERRAL_BONUS_DAYS } from '../data/defaults';
import { formatUsd } from '../lib/format';
import { supabase } from '../lib/supabase';

type LandingPlan = { id: string; name: string; duration: string; price: number; description: string; featured: boolean; unit: string };
const initialPlans: LandingPlan[] = plans.map((plan) => ({ ...plan }));

const faq = [
  { q: '¿Nexochek es solo para repartidores?', a: 'No. Está pensado para cualquier persona que genera ingresos en movimiento: delivery, mototaxi, transporte, encomiendas, servicios propios y trabajos por cuenta propia.' },
  { q: '¿Tengo que descargar una aplicación?', a: 'Nexochek se instala desde el navegador como una PWA independiente. En Android puedes instalarla desde Chrome; en iPhone, desde Safari con Compartir → Añadir a pantalla de inicio.' },
  { q: '¿En qué países está disponible?', a: 'La experiencia inicial contempla Venezuela (VES), Colombia (COP) y Perú (PEN), con catálogos y métodos de pago locales. En Ajustes puedes cambiar el país, elegir USD como moneda de trabajo y editar la tasa de referencia.' },
  { q: '¿Cómo se calcula la ganancia libre?', a: 'Se suman cobros y propinas, y se descuentan los gastos que registres, las comisiones de tus plataformas y, si lo configuras, el costo operativo por kilómetro.' },
  { q: '¿Qué pasa si no tengo internet en la calle?', a: 'La app está preparada para PWA y caché local. En el modo de prueba tus movimientos quedan guardados en el dispositivo; con Supabase configurado se sincronizan al recuperar conexión.' },
  { q: '¿Cómo se valida una invitación?', a: 'La bonificación de siete días se habilita cuando la cuenta invitada registra al menos cinco movimientos nuevos de una unidad de su moneda cada uno, incluidos tres ingresos que sumen cinco unidades, en tres fechas UTC y durante al menos 48 horas. Las cuentas vinculadas a una misma instalación no reciben recompensa entre sí. Con tu consentimiento, la prueba usa un ID aleatorio y un hash probabilístico de señales generales del navegador; no es una identidad de hardware ni garantiza reconocer cada reinstalación.' },
  { q: '¿Puedo probarla antes de elegir un plan?', a: 'Sí. Puedes entrar en modo demo para conocer las vistas principales. Sin catálogo conectado mostramos precios de referencia; con Supabase, la página lee los planes activos de `plan_catalog`.' },
];

const highlights = [
  { icon: Zap, title: 'Registra sin frenar', text: 'Un ingreso, una propina o un gasto en pocos toques. Tu jornada sigue; tus números también.' },
  { icon: CircleDollarSign, title: 'Mira lo que sí te queda', text: 'Bruto, gastos, comisiones y ganancia libre reunidos en una lectura fácil.' },
  { icon: Compass, title: 'Tu trabajo, a tu manera', text: 'Organiza tus canales, moneda, metas y semana con reglas que tienen sentido para ti.' },
];

const comparisonRows = [
  { feature: 'Registro de ingresos, propinas, gastos y notas', nexochek: 'Incluido', other: 'Varía por producto' },
  { feature: 'Ganancia neta con comisiones y costo por km', nexochek: 'Configurable', other: 'Depende de la app' },
  { feature: 'VES · COP · PEN, USD opcional y tasa manual editable', nexochek: 'Incluido', other: 'Disponibilidad variable' },
  { feature: 'Canales propios con color e insignia', nexochek: 'Editable', other: 'Puede requerir ajustes' },
  { feature: 'Metas diaria/semanal y semana configurable', nexochek: 'Incluido', other: 'Varía por producto' },
  { feature: 'Sin claves de apps externas ni rastreo GPS', nexochek: 'Diseñado así', other: 'Política de cada proveedor' },
  { feature: 'Modo local y sincronización opcional', nexochek: 'Según despliegue', other: 'Depende del proveedor' },
];

export default function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [availablePlans, setAvailablePlans] = useState(initialPlans);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    const loadPlans = async () => {
      const { data, error } = await client.from('plan_catalog').select('id,name,duration_days,price_usd,description,sort_order').eq('is_active', true).order('sort_order');
      if (!active || error || !Array.isArray(data)) return;
      if (!data.length) { setAvailablePlans([]); return; }
      const configuredPlans = data.map((row) => {
        const durationDays = Number(row.duration_days);
        const price = Number(row.price_usd);
        if (!Number.isFinite(durationDays) || durationDays <= 0 || !Number.isFinite(price) || price < 0) return null;
        const unit = durationDays === 30 ? 'por mes' : durationDays === 90 ? 'cada 3 meses' : durationDays === 365 ? 'por año' : `cada ${durationDays} días`;
        return { id: String(row.id), name: String(row.name || 'Plan'), duration: `${durationDays} días`, price, description: String(row.description || 'Acceso completo a Nexochek.'), featured: String(row.id) === 'route', unit };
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
          <div className="hero-glow hero-glow-blue" /><div className="hero-glow hero-glow-red" />
          <div className="hero-grid landing-container">
            <div className="hero-copy">
              <div className="hero-kicker"><span className="kicker-spark"><Sparkles size={13} /></span> PARA QUIENES HACEN QUE EL DÍA CUENTE <span className="kicker-line" /></div>
              <h1>Tu jornada no para.<br /><span>Tus cuentas,</span><br />por fin <span className="headline-gradient">claras.</span></h1>
              <p className="hero-description">La forma más sencilla de saber cuánto ganaste de verdad, entre viajes, entregas y cada parada del camino.</p>
              <div className="hero-actions"><PwaInstallButton className="button button-primary button-large hero-install-button" label="Instalar Nexochek" openLabel="Abrir Nexochek" /><a className="hero-text-link" href="#como-funciona"><span className="play-button"><Play size={12} fill="currentColor" /></span> Descubre cómo funciona</a></div>
              <div className="hero-proof"><div className="avatar-stack"><span className="proof-avatar proof-orange">M</span><span className="proof-avatar proof-blue">J</span><span className="proof-avatar proof-lilac">A</span></div><div><strong>Hecha para la vida real</strong><span>Hecha para trabajar en movimiento.</span></div><span className="proof-divider" /><div className="proof-country"><Globe2 size={14} /> VE · CO · PE</div></div>
            </div>
            <div className="hero-art-wrap" aria-label="Vista ilustrativa de la experiencia Nexochek">
              <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
              <div className="hero-logo-aura"><img src="/assets/nexochek-mark-512.png" alt="Isotipo oficial de Nexochek" draggable={false} /></div>
              <div className="hero-floating-chip chip-top"><span className="chip-icon chip-mint"><TrendingUp size={15} /></span><span><small>Ganancia libre</small><strong>Se siente mejor</strong></span><span className="chip-up"><ArrowUpRight size={14} /></span></div>
              <div className="hero-mini-card"><div className="mini-card-top"><span className="mini-eyebrow">TU JORNADA, EN CLARO</span><span className="mini-live"><span /> vista ilustrativa</span></div><div className="mini-card-middle"><div><span>Más control.<br />Menos cuentas pendientes.</span><strong>Todo en un solo lugar.</strong></div><div className="mini-chart" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div></div><div className="mini-card-bottom"><span><span className="legend-dot legend-indigo" /> Ingresos</span><span><span className="legend-dot legend-coral" /> Gastos</span><span className="mini-arrow"><ArrowUpRight size={15} /></span></div></div>
              <div className="hero-floating-chip chip-bottom"><span className="chip-icon chip-coral"><MapPin size={15} /></span><span><small>Allá afuera,</small><strong>todo queda anotado</strong></span><BadgeCheck size={16} className="chip-check" /></div>
              <div className="hero-art-caption"><span className="caption-line" /> Una herramienta que sí va contigo</div>
            </div>
          </div>
          <div className="hero-base landing-container"><span><ShieldCheck size={15} /> Tus datos, bajo tu control</span><span className="hero-base-line" /><span>Sin ruido. Solo lo que necesitas.</span></div>
        </section>

        <section className="meaning-strip" aria-label="Qué significa Nexochek"><div className="landing-container meaning-inner"><div className="meaning-intro"><span className="eyebrow">UN NOMBRE, UNA IDEA</span><h2>El control empieza<br />cuando todo <em>conecta.</em></h2></div><div className="meaning-divider" /><div className="meaning-block"><span className="meaning-word nexo-word">Nexo</span><p>El punto que une ingresos, gastos, comisiones, tasas y metas en un solo lugar.</p></div><div className="meaning-cross"><ArrowRight size={20} /></div><div className="meaning-block"><span className="meaning-word chek-word">Chek</span><p>La acción rápida y confiable para chequear, verificar y cuadrar tus cuentas.</p></div></div></section>

        <section className="section section-benefits" id="beneficios"><div className="landing-container"><div className="section-heading centered"><span className="eyebrow eyebrow-on-light">MÁS CLARIDAD EN CADA VUELTA</span><h2>El día es tuyo.<br /><span>Que tus números también.</span></h2><p>Menos cuentas en la cabeza. Más claridad para decidir qué hacer con lo que ganas.</p></div><div className="benefit-grid">{highlights.map(({ icon: Icon, title, text }, index) => <article className={`benefit-card benefit-card-${index + 1}`} key={title}><div className="benefit-icon"><Icon size={20} /></div><span className="benefit-number">0{index + 1}</span><h3>{title}</h3><p>{text}</p><div className="benefit-line" /></article>)}</div></div></section>

        <section className="section comparison-section" id="comparativa"><div className="landing-container"><div className="comparison-heading"><div><span className="eyebrow eyebrow-on-light">NEXOCHEK VS. OTRAS APPS</span><h2>Compara lo que<br /><span>de verdad importa.</span></h2></div><p>Una vista transparente de las funciones de Nexochek y los criterios que pueden variar entre alternativas.</p></div><div className="comparison-table-wrap"><table className="comparison-table"><thead><tr><th scope="col">Función</th><th scope="col"><span className="comparison-brand-mark">Nexochek</span></th><th scope="col">Otras apps</th></tr></thead><tbody>{comparisonRows.map((row) => <tr key={row.feature}><th scope="row">{row.feature}</th><td><span className="comparison-included"><Check size={14} />{row.nexochek}</span></td><td>{row.other}</td></tr>)}</tbody></table></div><p className="comparison-disclaimer">Comparación funcional orientativa, no asociada a una marca en particular. Las demás aplicaciones varían según proveedor, país y plan; revisa sus términos y privacidad.</p></div></section>

        <section className="section how-section" id="como-funciona"><div className="landing-container how-grid"><div className="how-copy"><span className="eyebrow eyebrow-on-light">FÁCIL DESDE EL PRIMER DÍA</span><h2>Menos pasos.<br /><span>Más perspectiva.</span></h2><p>Diseñamos Nexochek para el ritmo de la calle. Lo importante está a mano, y el tablero real espera dentro de tu espacio privado.</p><Link className="button button-dark button-large" to="/registro">Conoce tu espacio <ArrowRight size={16} /></Link><div className="how-note"><LockKeyhole size={15} /> Tu espacio operativo es privado. Esta página solo te cuenta cómo funciona.</div></div><div className="steps-card"><div className="steps-heading"><span>ASÍ DE SIMPLE</span><span className="steps-illustration"><MousePointer2 size={15} /></span></div><div className="step-row"><span className="step-index">01</span><div className="step-icon"><Wallet size={18} /></div><div><strong>Anota lo que entra y sale</strong><p>Viajes, propinas y gastos con los datos que te importan.</p></div><Check size={16} className="step-check" /></div><div className="step-connector" /><div className="step-row"><span className="step-index">02</span><div className="step-icon step-icon-orange"><TrendingUp size={18} /></div><div><strong>Entiende tu ganancia real</strong><p>Comisiones y costos incluidos. Sin hacer cuentas al final.</p></div><Check size={16} className="step-check" /></div><div className="step-connector" /><div className="step-row"><span className="step-index">03</span><div className="step-icon step-icon-green"><Compass size={18} /></div><div><strong>Avanza hacia tus metas</strong><p>Una vista para hoy, la semana y el camino recorrido.</p></div><Check size={16} className="step-check" /></div><div className="steps-footnote"><span className="steps-spark"><Sparkles size={13} /></span> Lista para ir a donde te lleve el día.</div></div></div></section>

        <section className="countries-section" id="paises"><div className="landing-container countries-inner"><div className="countries-copy"><span className="eyebrow">CERCA DE TU DÍA A DÍA</span><h2>Tres países.<br /><span>Una misma claridad.</span></h2><p>La base ya está lista para acompañarte con moneda local, metas y tasas de referencia editables.</p><Link className="light-link" to="/registro">Configurar mi país <ArrowRight size={15} /></Link></div><div className="country-cards">{(Object.entries(COUNTRIES) as [keyof typeof COUNTRIES, typeof COUNTRIES['VE']][]).map(([code, country], index) => <article className={`country-card country-card-${index + 1}`} key={code}><div className="country-card-top"><span className="country-flag">{country.flag}</span><span className="country-code">{code}</span></div><h3>{country.label}</h3><div className="country-currency">{country.currency}<span>{country.currencyName}</span></div><div className="country-card-rule" /><div className="country-foot"><span>Moneda local</span><span className="country-check"><Check size={12} /></span></div></article>)}</div></div></section>

        <section className="section plans-section" id="planes"><div className="landing-container"><div className="plans-heading"><div><span className="eyebrow eyebrow-on-light">UNA INVERSIÓN QUE SE SIENTE LIGERA</span><h2>Más calma, por <span>menos.</span></h2><p>Empieza a tu ritmo. Elige el tiempo que mejor te funciona.</p></div><div className="plans-config-note"><span className="plans-note-dot" />Precios referenciales · configurables</div></div><div className="plan-grid">{availablePlans.length ? availablePlans.map((plan) => <article className={`plan-card${plan.featured ? ' plan-featured' : ''}`} key={plan.id}>{plan.featured && <div className="plan-popular"><Sparkles size={12} /> MÁS ELEGIDO</div>}<div className="plan-topline"><span className="plan-duration">{plan.duration}</span><span className="plan-status"><Check size={12} /> acceso completo</span></div><h3>{plan.name}</h3><p className="plan-description">{plan.description}</p><div className="plan-price"><span>{formatUsd(plan.price)}</span><small>USD <i>/</i> {plan.unit}</small></div><ul>{['Hoy, Semana e Historial', 'Metas y gastos de tu actividad', 'Respaldo y sincronización', 'Ayuda desde la app'].map((item) => <li key={item}><Check size={14} />{item}</li>)}</ul><Link className={`button ${plan.featured ? 'button-primary' : 'button-plan'}`} to="/registro">Empezar con {plan.name}<ArrowRight size={15} /></Link><span className="plan-availability">30 días gratis · una vez por cuenta; control por instalación</span></article>) : <div className="plans-unavailable">Los planes están en actualización. Vuelve pronto para consultar la oferta vigente.</div>}</div><div className="referral-banner"><div className="referral-mark"><HeartHandshake size={22} /></div><div><strong>Comparte Nexochek con tu gente.</strong><span>Ganas {REFERRAL_BONUS_DAYS} días cuando complete actividad válida; no hay premio entre cuentas de la misma instalación.</span></div><Link to="/registro">Conoce los referidos <ArrowRight size={15} /></Link></div><p className="pricing-footnote">Los precios iniciales viven en <code>src/data/defaults.ts</code>; si Supabase está conectado, esta página publica los planes activos del catálogo.</p></div></section>

        <section className="faq-section"><div className="landing-container faq-grid"><div className="faq-intro"><span className="eyebrow">PREGUNTAS FRECUENTES</span><h2>Respuestas<br /><span>sin rodeos.</span></h2><p>¿Tienes otra pregunta? En la app encontrarás una ayuda rápida para seguir con tu jornada.</p><Link className="light-link" to="/login">Ir al centro de ayuda <ArrowRight size={15} /></Link></div><div className="faq-list">{faq.map((item, index) => <article className={`faq-item${openFaq === index ? ' faq-open' : ''}`} key={item.q}><button className="faq-question" onClick={() => setOpenFaq(openFaq === index ? null : index)} aria-expanded={openFaq === index}><span className="faq-count">0{index + 1}</span><span>{item.q}</span><ChevronDown size={17} /></button>{openFaq === index && <p className="faq-answer">{item.a}</p>}</article>)}</div></div></section>

        <section className="closing-section"><div className="landing-container closing-inner"><div className="closing-icon"><img src="/assets/nexochek-mark-512.png" alt="" draggable={false} /></div><div><span className="eyebrow">TU ESFUERZO MERECE CLARIDAD</span><h2>El siguiente paso es tuyo.</h2><p>Haz que cada kilómetro cuente, también en tus números.</p></div><Link className="button button-primary button-large" to="/registro">Crea tu cuenta <ArrowRight size={17} /></Link></div></section>
      </main>
      <footer className="public-footer"><div className="landing-container footer-top"><div className="footer-brand"><Link className="brand-lockup protected-copy" to="/"><span className="brand-mark"><img src="/assets/nexochek-mark-512.png" alt="" draggable={false} /></span><span className="brand-wordmark"><img src="/assets/nexochek-wordmark.png" alt="" draggable={false} /></span></Link><p>Tu centro de control financiero en la calle.</p></div><div className="footer-links"><div><strong>Descubre</strong><a href="#beneficios">Beneficios</a><a href="#como-funciona">Cómo funciona</a><a href="#comparativa">Comparativa</a><a href="#planes">Planes</a></div><div><strong>Tu cuenta</strong><Link to="/login">Iniciar sesión</Link><Link to="/registro">Registrarse</Link></div><div><strong>Información</strong><Link to="/terminos">Términos de servicio</Link><Link to="/privacidad">Política de privacidad</Link><a href="#paises">Cobertura</a></div></div></div><div className="landing-container footer-security"><SecuritySeal /></div><div className="landing-container footer-bottom"><span>© {new Date().getFullYear()} Nexochek. El camino es tuyo.</span><span><LockKeyhole size={13} /> Diseñada con privacidad desde el inicio</span></div></footer>
    </div>
  );
}
