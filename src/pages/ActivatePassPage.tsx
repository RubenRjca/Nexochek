import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BadgeCheck, Check, ChevronRight, CircleDollarSign, Clock3, Copy, CreditCard, ExternalLink, Landmark, LockKeyhole, QrCode, RefreshCw, ShieldCheck, WalletCards } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { COUNTRIES, plans as defaultPlans } from '../data/defaults';
import { supabase } from '../lib/supabase';
import type { CountryCode } from '../types';

type PassPlan = { id: string; name: string; duration_days: number; price_usd: number; description: string };
type PaymentConfig = {
  fx_rates: Record<string, number>;
  airtm_username: string | null;
  airtm_link: string | null;
  binance_usdt_address: string | null;
  binance_network: string | null;
  binance_payment_link: string | null;
  ubii_enabled: boolean;
  binance_enabled: boolean;
  airtm_enabled: boolean;
  sandbox_mode: boolean;
  is_admin: boolean;
};
type PaymentOrder = {
  id: string;
  user_id: string;
  plan_id: string;
  pass_days: number;
  provider: 'ubii' | 'binance' | 'airtm';
  payment_method: 'ubii_card' | 'ubii_c2p' | 'binance_usdt' | 'airtm';
  country: CountryCode;
  price_usd: number | string;
  amount_due: number | string;
  currency: string;
  fx_rate: number | string;
  environment: 'sandbox' | 'production';
  status: 'pending' | 'submitted' | 'approved' | 'declined' | 'cancelled';
  provider_reference: string | null;
  phone_last4: string | null;
  paid_at: string | null;
  expires_at: string;
  gateway_metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};
type OrderResult = { order?: PaymentOrder; checkoutUrl?: string | null; sandbox?: boolean };

const ORDER_CONFIRMATION_UNCERTAIN = 'No pudimos confirmar la orden. Revisa tus órdenes antes de volver a intentarlo; si ya pagaste, contacta con soporte.';

function isOrderCreationRequest(path: string, method: string) {
  return method.toUpperCase() === 'POST' && (path.endsWith('/checkout') || path.endsWith('/orders'));
}

const fallbackPlans: PassPlan[] = defaultPlans.map((plan) => ({
  id: plan.id,
  name: plan.name,
  duration_days: Number.parseInt(plan.duration, 10),
  price_usd: plan.price,
  description: plan.description,
}));

async function getToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || null;
}

function paymentErrorMessage(status: number, message: unknown, path: string, method: string) {
  const detail = typeof message === 'string' ? message.trim().toLocaleLowerCase('es') : '';
  if (status === 401 || /(?:inicia sesión|sesión|session).*(?:expir|activa|válida|reemplaz|cerr)|authentication is required/i.test(detail)) {
    return 'Tu sesión venció o ya no está activa. Inicia sesión de nuevo y vuelve a intentarlo.';
  }
  if (/plan|pase/.test(detail) && /(?:no.*disponible|not available|selecciona|select)/.test(detail)) {
    return 'Este pase ya no está disponible. Elige otro e inténtalo de nuevo.';
  }
  if (/demasiad[oa]s|too many/.test(detail)) {
    return 'Tienes varias órdenes recientes en curso. Revisa tus órdenes antes de crear otra.';
  }
  if (/rate.?limit/.test(detail) || status === 429) {
    return 'Se hicieron demasiados intentos. Espera unos minutos y vuelve a probar.';
  }
  if (/contacta.*soporte|contact support/i.test(detail)) return ORDER_CONFIRMATION_UNCERTAIN;
  if (/referencia|operación|operation id/.test(detail)) {
    return 'No pudimos registrar el ID de operación. Revisa que corresponda a esta orden e inténtalo de nuevo.';
  }
  if (/no se activ[oó] el pase|no se proces[oó] el pago/.test(detail)) {
    return 'No se activó el Pase. Revisa tus órdenes antes de volver a intentarlo.';
  }
  if (/habilitad|no está disponible|not enabled|not available|bloquead|blocked|credencial|servidor|server|webhook|https|sandbox|contrato|conciliación|configuración de pagos|payment configuration|payment server/i.test(detail)) {
    return 'Esta forma de pago todavía no está disponible. Prueba otra opción o inténtalo más tarde.';
  }
  if (status === 403) return 'No pudimos validar tu sesión o esta forma de pago. Vuelve a iniciar sesión o elige otra opción.';
  if (status >= 500 && isOrderCreationRequest(path, method)) return ORDER_CONFIRMATION_UNCERTAIN;
  if (status >= 500) return 'El servicio de pagos no está disponible ahora. Inténtalo de nuevo más tarde.';
  if (path.endsWith('/config')) return 'No pudimos cargar las opciones de pago. Inténtalo de nuevo más tarde.';
  if (path.endsWith('/orders') && method === 'GET') return 'No pudimos cargar tus órdenes de pago. Inténtalo de nuevo más tarde.';
  if (path.endsWith('/submit-reference')) return 'No pudimos enviar el ID de operación. Revisa los datos e inténtalo de nuevo.';
  return 'No pudimos completar la solicitud de pago. Revisa los datos e inténtalo de nuevo.';
}

async function paymentApi<T>(path: string, method = 'GET', body?: unknown): Promise<{ data?: T; error?: string }> {
  try {
    const token = await getToken();
    if (!token) return { error: 'Inicia sesión en tu cuenta NexoCheck para continuar con el pago.' };
    const response = await fetch(path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    });
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      if (isOrderCreationRequest(path, method)) return { error: ORDER_CONFIRMATION_UNCERTAIN };
      if (response.ok) return { error: 'El servicio de pagos respondió de forma inesperada. Inténtalo de nuevo.' };
      return { error: paymentErrorMessage(response.status, null, path, method) };
    }
    if (!response.ok) {
      const message = payload && typeof payload === 'object' && !Array.isArray(payload) && 'error' in payload ? payload.error : null;
      return { error: paymentErrorMessage(response.status, message, path, method) };
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { error: isOrderCreationRequest(path, method) ? ORDER_CONFIRMATION_UNCERTAIN : 'El servicio de pagos respondió de forma inesperada. Inténtalo de nuevo.' };
    }
    return { data: payload as T };
  } catch {
    return { error: isOrderCreationRequest(path, method)
      ? ORDER_CONFIRMATION_UNCERTAIN
      : 'No pudimos conectar con el servicio de pagos. Revisa tu conexión e inténtalo de nuevo.' };
  }
}

function money(value: number, currency: string) {
  try { return new Intl.NumberFormat('es', { style: 'currency', currency, maximumFractionDigits: currency === 'VES' ? 2 : 2 }).format(value); }
  catch { return `${value.toFixed(2)} ${currency}`; }
}

function statusLabel(status: PaymentOrder['status']) {
  const labels: Record<PaymentOrder['status'], string> = {
    pending: 'Pendiente', submitted: 'En revisión', approved: 'Pago confirmado', declined: 'No confirmado', cancelled: 'Cancelado',
  };
  return labels[status];
}

function methodLabel(method: PaymentOrder['payment_method']) {
  const labels: Record<PaymentOrder['payment_method'], string> = {
    ubii_card: 'Ubii · Tarjeta internacional',
    ubii_c2p: 'Ubii · Pago Móvil / C2P',
    binance_usdt: 'Binance Pay · USDT',
    airtm: 'Airtm',
  };
  return labels[method];
}

function isoDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
}

export default function ActivatePassPage() {
  const { user, refreshTrial } = useAuth();
  const { data } = useFinance();
  const country = data.settings.country;
  const countryInfo = COUNTRIES[country];
  const [plans, setPlans] = useState<PassPlan[]>(fallbackPlans);
  const [selectedPlanId, setSelectedPlanId] = useState('route');
  const [selectedMethod, setSelectedMethod] = useState<PaymentOrder['payment_method']>('airtm');
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);
  const [configError, setConfigError] = useState('');
  const [plansLoading, setPlansLoading] = useState(true);
  const [configLoading, setConfigLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [submittingReference, setSubmittingReference] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [reference, setReference] = useState('');
  const [phone, setPhone] = useState('');
  const [copiedOrder, setCopiedOrder] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const selectedPlan = useMemo(() => plans.find((plan) => plan.id === selectedPlanId) || plans[0], [plans, selectedPlanId]);
  const c2pAmount = selectedPlan && config?.fx_rates?.VE ? selectedPlan.price_usd * Number(config.fx_rates.VE) : 0;
  const inSandbox = config?.sandbox_mode !== false;
  const availableMethods = useMemo(() => {
    const methods: { id: PaymentOrder['payment_method']; title: string; description: string; icon: typeof CreditCard; countryNote: string }[] = [
      { id: 'ubii_card', title: 'Tarjetas internacionales', description: 'Paga con tarjeta en la página segura de Ubii.', icon: CreditCard, countryNote: 'VE · CO · PE' },
      { id: 'binance_usdt', title: 'Binance Pay · USDT', description: 'El Pase se activa cuando Binance confirma el pago.', icon: CircleDollarSign, countryNote: 'VE · CO · PE' },
      { id: 'airtm', title: 'Airtm', description: 'Paga desde tu cuenta Airtm y registra el ID de operación para revisión.', icon: WalletCards, countryNote: 'VE · CO · PE' },
    ];
    if (country === 'VE') methods.splice(1, 0, { id: 'ubii_c2p', title: 'Pago Móvil · C2P', description: 'Solo Venezuela. Guardamos los últimos cuatro dígitos del teléfono.', icon: Landmark, countryNote: 'Solo VE' });
    return methods;
  }, [country]);

  const loadOrders = useCallback(async () => {
    const result = await paymentApi<{ orders: PaymentOrder[] }>('/api/payments/orders');
    if (result.data) {
      setOrders(result.data.orders || []);
      const approved = result.data.orders?.some((order) => order.status === 'approved');
      if (approved) refreshTrial();
    }
    setOrdersLoading(false);
    return result;
  }, [refreshTrial]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setConfigLoading(true);
      setPlansLoading(true);
      const [configResult, plansResult] = await Promise.all([
        paymentApi<PaymentConfig>('/api/payments/config'),
        supabase ? supabase.from('plan_catalog').select('id,name,duration_days,price_usd,description').eq('is_active', true).in('duration_days', [30, 90, 365]).order('sort_order') : Promise.resolve({ data: null, error: null }),
      ]);
      if (!active) return;
      if (configResult.data) setConfig(configResult.data);
      else setConfigError(configResult.error || 'No pudimos cargar la configuración de pagos.');
      if (plansResult.data?.length) {
        const catalog = plansResult.data.map((row) => ({
          id: String(row.id), name: String(row.name || 'Pase'), duration_days: Number(row.duration_days),
          price_usd: Number(row.price_usd), description: String(row.description || 'Acceso completo a NexoCheck.'),
        })).filter((plan) => [30, 90, 365].includes(plan.duration_days) && Number.isFinite(plan.price_usd) && plan.price_usd > 0);
        if (catalog.length) setPlans(catalog);
      }
      setConfigLoading(false);
      setPlansLoading(false);
      setOrdersLoading(true);
      const orderResult = await paymentApi<{ orders: PaymentOrder[] }>('/api/payments/orders');
      if (!active) return;
      if (orderResult.data) setOrders(orderResult.data.orders || []);
      setOrdersLoading(false);
    };
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedPlanId && plans.length) setSelectedPlanId(plans[0].id);
    else if (!plans.some((plan) => plan.id === selectedPlanId) && plans.length) setSelectedPlanId(plans[0].id);
  }, [plans, selectedPlanId]);

  useEffect(() => {
    if (!orders.some((order) => order.status === 'pending' || order.status === 'submitted') || user?.isDemo) return;
    const interval = window.setInterval(() => { void loadOrders(); }, 15000);
    return () => window.clearInterval(interval);
  }, [orders, loadOrders, user?.isDemo]);

  useEffect(() => {
    const approved = orders.find((order) => order.status === 'approved');
    if (approved) refreshTrial();
  }, [orders, refreshTrial]);

  const createOrder = async () => {
    if (!selectedPlan || !config || user?.isDemo) return;
    setCreating(true);
    setActionMessage('');
    setActiveOrder(null);
    setReference('');
    setPhone('');
    const endpoint = selectedMethod === 'binance_usdt' ? '/api/payments/binance/checkout'
      : selectedMethod === 'ubii_card' || selectedMethod === 'ubii_c2p' ? '/api/payments/ubii/checkout'
        : '/api/payments/orders';
    const result = await paymentApi<OrderResult>(endpoint, 'POST', {
      planId: selectedPlan.id,
      provider: selectedMethod === 'airtm' ? 'airtm' : undefined,
      paymentMethod: selectedMethod,
    });
    setCreating(false);
    if (result.error || !result.data?.order) {
      setActionMessage(result.error || ORDER_CONFIRMATION_UNCERTAIN);
      return;
    }
    const order = result.data.order;
    setActiveOrder(order);
    setActionMessage(result.data.sandbox
      ? 'Orden de prueba creada. No se realizará ningún cobro ni se activará el Pase.'
      : 'Orden creada. El Pase se activará cuando el pago quede confirmado.');
    await loadOrders();
    if (result.data.checkoutUrl && !order.gateway_metadata?.checkout_url) {
      setActiveOrder({ ...order, gateway_metadata: { ...(order.gateway_metadata || {}), checkout_url: result.data.checkoutUrl } });
    }
  };

  const submitReference = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeOrder || !reference.trim()) return;
    setSubmittingReference(true);
    setActionMessage('');
    const result = await paymentApi<{ order: PaymentOrder }>('/api/payments/submit-reference', 'POST', {
      orderId: activeOrder.id,
      reference: reference.trim(),
      phone: activeOrder.payment_method === 'ubii_c2p' ? phone.trim() : undefined,
    });
    setSubmittingReference(false);
    if (result.error || !result.data?.order) {
      setActionMessage(result.error || 'No pudimos enviar el ID de operación.');
      return;
    }
    setActiveOrder(result.data.order);
    setActionMessage('ID recibido y asociado a la orden. El equipo revisará el pago y el Pase se activará al confirmarlo.');
    await loadOrders();
  };

  const copyOrderId = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedOrder(true);
      window.setTimeout(() => setCopiedOrder(false), 1800);
    } catch {
      window.prompt('Copia el número de orden', value);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    const result = await loadOrders();
    if (result.error) setActionMessage(result.error);
    setRefreshing(false);
  };

  const activeCheckoutUrl = activeOrder?.gateway_metadata?.checkout_url;
  const checkoutUrl = typeof activeCheckoutUrl === 'string' ? activeCheckoutUrl : null;
  const activeMethod = activeOrder ? activeOrder.payment_method : null;
  const airtmDisplayLink = config?.airtm_link || config?.airtm_username ? config.airtm_link || `https://airtm.me/${encodeURIComponent(config.airtm_username || '')}` : null;
  const startDisabled = !config || configLoading || plansLoading || !selectedPlan || creating || user?.isDemo
    || (!inSandbox && !((selectedMethod === 'ubii_card' || selectedMethod === 'ubii_c2p') ? config.ubii_enabled : selectedMethod === 'binance_usdt' ? config.binance_enabled : config.airtm_enabled))
    || (!inSandbox && selectedMethod === 'airtm' && !airtmDisplayLink);

  return <div className="activate-pass-page">
    <div className="page-heading activate-pass-heading">
      <div><div className="date-overline"><span className="date-pulse" />TU ACCESO, A TU RITMO</div><h1>Activar Pase <span>Pago.</span></h1><p>Elige cuánto tiempo quieres continuar y una opción disponible para {countryInfo.label}.</p></div>
      <Link className="button button-soft" to="/app/settings"><ArrowLeft size={15} /> Volver a Ajustes</Link>
    </div>

    {config?.sandbox_mode && <div className="payment-sandbox-banner"><ShieldCheck size={17} /><div><strong>Pagos en modo de prueba</strong><span>No se realizará ningún cobro ni se activará el Pase.</span></div><span>PRUEBAS</span></div>}
    {configError && <div className="payment-alert" role="alert"><LockKeyhole size={17} /><div><strong>No pudimos cargar las opciones de pago.</strong><span>{configError}</span></div></div>}
    {user?.isDemo && <div className="payment-alert" role="status"><LockKeyhole size={17} /><div><strong>La cuenta de prueba no puede realizar compras.</strong><span>Inicia sesión con tu cuenta NexoCheck para continuar.</span></div></div>}

    <div className="activate-pass-layout">
      <section className="activate-pass-main">
        <div className="panel pass-plan-panel" id="paquetes">
          <div className="payment-panel-heading"><span className="payment-step-number">01</span><div><h2>Elige tu Pase</h2><p>Los días se acreditan después de confirmar el pago.</p></div><BadgeCheck size={19} /></div>
          {plansLoading ? <div className="payment-loading"><RefreshCw size={16} className="spin" /> Cargando los pases…</div> : plans.length ? <div className="pass-plan-options">{plans.map((plan) => <button className={`pass-plan-option${selectedPlanId === plan.id ? ' selected' : ''}${plan.id === 'route' ? ' pass-plan-featured' : ''}`} type="button" key={plan.id} aria-pressed={selectedPlanId === plan.id} onClick={() => setSelectedPlanId(plan.id)}>
            <span className="pass-plan-radio"><i /></span><span className="pass-plan-name"><strong>{plan.name}</strong><small>{plan.duration_days} días de acceso</small></span><span className="pass-plan-price"><strong>{money(plan.price_usd, 'USD')}</strong><small>USD</small></span>{plan.id === 'route' && <span className="pass-featured-tag">POPULAR</span>}
          </button>)}</div> : <div className="payment-empty">No hay pases activos de 30, 90 o 365 días en el catálogo.</div>}
        </div>

        <div className="panel payment-method-panel">
          <div className="payment-panel-heading"><span className="payment-step-number">02</span><div><h2>Elige cómo pagar</h2><p>{countryInfo.flag} {countryInfo.label} · Opciones visibles según tu país.</p></div><WalletCards size={19} /></div>
          <div className="payment-method-options">{availableMethods.map(({ id, title, description, icon: Icon, countryNote }) => {
            const disabledByConfig = !inSandbox && !((id === 'ubii_card' || id === 'ubii_c2p') ? config?.ubii_enabled : id === 'binance_usdt' ? config?.binance_enabled : config?.airtm_enabled);
            const disabledAirtm = id === 'airtm' && !inSandbox && !airtmDisplayLink;
            return <button type="button" key={id} className={`payment-method-option${selectedMethod === id ? ' selected' : ''}${disabledByConfig || disabledAirtm ? ' unavailable' : ''}`} aria-pressed={selectedMethod === id} onClick={() => setSelectedMethod(id)}>
              <span className="payment-method-icon"><Icon size={18} /></span><span className="payment-method-copy"><strong>{title}</strong><small>{description}</small><em>{countryNote}</em></span><span className="payment-method-check">{selectedMethod === id && <Check size={15} />}</span>
              {(disabledByConfig || disabledAirtm) && <span className="payment-unavailable-tag">Pendiente</span>}
            </button>;
          })}</div>

          {selectedMethod === 'airtm' && <div className="payment-provider-details airtm-provider-details"><div className="payment-provider-detail-icon"><WalletCards size={17} /></div><div><strong>Datos para Airtm</strong><span>{config?.airtm_username ? `Usuario: ${config.airtm_username}` : 'Datos de Airtm no disponibles'}{airtmDisplayLink ? ' · Enlace de pago disponible' : ''}</span></div>{airtmDisplayLink && <a className="button button-soft button-small" href={airtmDisplayLink} target="_blank" rel="noopener noreferrer">Abrir Airtm <ExternalLink size={13} /></a>}</div>}
          {selectedMethod === 'ubii_c2p' && <div className="payment-provider-details"><div className="payment-provider-detail-icon"><Landmark size={17} /></div><div><strong>Pago Móvil / C2P</strong><span>El teléfono no se guarda completo; solo conservamos sus últimos cuatro dígitos.</span></div></div>}
          {selectedMethod === 'binance_usdt' && <div className="payment-provider-details"><div className="payment-provider-detail-icon"><CircleDollarSign size={17} /></div><div><strong>Confirmación por Binance Pay</strong><span>El Pase se activa cuando Binance confirma el pago. No se activa al enviar una transferencia.</span></div></div>}

          <div className="payment-total-row"><div><span>Total del Pase</span><small>{selectedPlan ? `${selectedPlan.duration_days} días · ${money(selectedPlan.price_usd, 'USD')}` : '—'}</small></div><strong>{selectedMethod === 'ubii_c2p' ? money(c2pAmount, 'VES') : selectedMethod === 'binance_usdt' ? `${Number(selectedPlan?.price_usd || 0).toFixed(2)} USDT` : money(Number(selectedPlan?.price_usd || 0), 'USD')}</strong></div>
          <button className="button button-primary button-large payment-create-button" type="button" onClick={() => { void createOrder(); }} disabled={startDisabled}>
            {creating ? <RefreshCw size={16} className="spin" /> : <LockKeyhole size={16} />}{creating ? 'Creando orden segura…' : inSandbox ? 'Crear orden de prueba' : 'Crear orden y continuar'}<ChevronRight size={16} />
          </button>
          <div className="payment-security-line"><ShieldCheck size={14} /> Tus datos de tarjeta no pasan por NexoCheck. El Pase se activa cuando el pago queda confirmado.</div>
          {actionMessage && <p className="payment-action-message" role="status">{actionMessage}</p>}
        </div>
      </section>

      <aside className="activate-pass-aside">
        <div className="panel payment-summary-card"><span className="panel-kicker">RESUMEN</span><h2>{selectedPlan?.name || 'Pase'}</h2><div className="payment-summary-duration"><Clock3 size={15} /> {selectedPlan?.duration_days || 0} días de acceso</div><div className="payment-summary-divider" /><div className="payment-summary-line"><span>Precio del Pase</span><strong>{money(Number(selectedPlan?.price_usd || 0), 'USD')}</strong></div><div className="payment-summary-line"><span>Método</span><strong>{methodLabel(selectedMethod)}</strong></div><div className="payment-summary-total"><span>Total</span><strong>{selectedMethod === 'ubii_c2p' ? money(c2pAmount, 'VES') : selectedMethod === 'binance_usdt' ? `${Number(selectedPlan?.price_usd || 0).toFixed(2)} USDT` : money(Number(selectedPlan?.price_usd || 0), 'USD')}</strong></div><div className="payment-summary-note"><LockKeyhole size={14} /> El pase se activa solo después de la confirmación segura.</div><Link to="/app/settings#plan" className="payment-manage-link">Ver el estado de tu Pase <ArrowLeft size={13} /></Link></div>
        <div className="payment-privacy-note"><ShieldCheck size={18} /><div><strong>Confirmación segura</strong><span>El Pase se activa cuando el pago queda confirmado y la orden se asocia a tu cuenta.</span></div></div>
      </aside>
    </div>

    {activeOrder && <section className={`panel payment-active-order${activeOrder.status === 'approved' ? ' is-approved' : ''}`} aria-live="polite">
      <div className="payment-active-order-heading"><div className="payment-active-order-mark">{activeOrder.status === 'approved' ? <BadgeCheck size={20} /> : <Clock3 size={20} />}</div><div><span className="panel-kicker">ORDEN DE PAGO</span><h2>{statusLabel(activeOrder.status)}</h2><p>{methodLabel(activeOrder.payment_method)} · {activeOrder.pass_days} días</p></div><span className={`payment-order-status status-${activeOrder.status}`}>{statusLabel(activeOrder.status)}</span></div>
      <div className="payment-order-details"><div><span>Orden</span><strong>{activeOrder.id}</strong></div><button className="icon-button" type="button" aria-label="Copiar número de orden" onClick={() => { void copyOrderId(activeOrder.id); }} title={copiedOrder ? 'Copiado' : 'Copiar orden'}>{copiedOrder ? <Check size={15} /> : <Copy size={15} />}</button><div><span>Monto</span><strong>{money(Number(activeOrder.amount_due), activeOrder.currency)}</strong></div><div><span>Vence</span><strong>{isoDate(activeOrder.expires_at)}</strong></div></div>
      {activeOrder.environment === 'sandbox' && <div className="payment-sandbox-order-note"><ShieldCheck size={15} /> Orden de prueba: no se realizó ningún cobro ni se activó el Pase.</div>}
      {activeOrder.status === 'approved' && <div className="payment-approved-note"><Check size={15} /> Pago confirmado. Tu Pase ya está asociado a esta cuenta.</div>}
      {checkoutUrl && activeOrder.status === 'pending' && <div className="payment-checkout-link-row"><div><strong>Continúa en el sitio oficial del proveedor</strong><span>No ingreses datos de tarjeta en NexoCheck.</span></div><a className="button button-primary" href={checkoutUrl} target="_blank" rel="noopener noreferrer">Abrir pago seguro <ExternalLink size={14} /></a></div>}
      {activeMethod === 'airtm' && activeOrder.status === 'pending' && <div className="payment-airtm-instructions"><p>Realiza el pago desde tu cuenta Airtm usando los datos que aparecen arriba. Después, registra el ID de operación. El Pase se activará cuando el pago quede confirmado.</p>{airtmDisplayLink && <a href={airtmDisplayLink} target="_blank" rel="noopener noreferrer">Ir a Airtm <ExternalLink size={13} /></a>}</div>}
      {activeMethod && activeOrder.status === 'pending' && activeOrder.payment_method !== 'binance_usdt' && <form className="payment-reference-form" onSubmit={(event) => { void submitReference(event); }}>
        <div className="field-group"><label htmlFor="payment-reference">ID de operación / referencia</label><input id="payment-reference" value={reference} onChange={(event) => setReference(event.target.value)} maxLength={160} required placeholder="Ingresa el número que muestra el proveedor" /></div>
        {activeOrder.payment_method === 'ubii_c2p' && <div className="field-group"><label htmlFor="payment-phone">Teléfono usado en Pago Móvil</label><input id="payment-phone" type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={40} required placeholder="Ej. +58 412 123 4567" /></div>}
        <button className="button button-soft" type="submit" disabled={submittingReference || !reference.trim()}>{submittingReference ? <RefreshCw size={14} className="spin" /> : <ShieldCheck size={14} />}{submittingReference ? 'Enviando…' : 'Vincular ID de operación'}</button>
      </form>}
      {activeOrder.status === 'submitted' && <div className="payment-review-pending"><Clock3 size={15} /> Recibimos la referencia. El Pase se activará cuando el pago quede confirmado.</div>}
    </section>}

    <section className="panel payment-order-history"><div className="payment-history-heading"><div><span className="panel-kicker">TUS MOVIMIENTOS</span><h2>Órdenes recientes</h2></div><button className="icon-button" type="button" aria-label="Actualizar órdenes" onClick={() => { void refresh(); }} disabled={refreshing || ordersLoading}>{refreshing || ordersLoading ? <RefreshCw size={15} className="spin" /> : <RefreshCw size={15} />}</button></div>
      {ordersLoading ? <div className="payment-loading"><RefreshCw size={15} className="spin" /> Cargando órdenes…</div> : orders.length ? <div className="payment-history-list">{orders.map((order) => <button type="button" key={order.id} className="payment-history-row" onClick={() => { setActiveOrder(order); setActionMessage(''); }}><span className="payment-history-icon">{order.status === 'approved' ? <Check size={15} /> : order.provider === 'ubii' ? <CreditCard size={15} /> : order.provider === 'airtm' ? <WalletCards size={15} /> : <CircleDollarSign size={15} />}</span><span className="payment-history-copy"><strong>{methodLabel(order.payment_method)} · {order.pass_days} días</strong><small>{isoDate(order.created_at)} · Orden {order.id.slice(0, 8)}…</small></span><span className={`payment-order-status status-${order.status}`}>{statusLabel(order.status)}</span><strong className="payment-history-amount">{money(Number(order.amount_due), order.currency)}</strong><ChevronRight size={15} /></button>)}</div> : <div className="payment-empty"><QrCode size={18} /> Todavía no tienes órdenes de pago. Elige un Pase para comenzar.</div>}
    </section>

    <div className="payment-disclaimer"><LockKeyhole size={14} /> {countryInfo.flag} País de pago: {countryInfo.label}. Si cambias tu región en Ajustes, las opciones se actualizarán según la configuración de tu cuenta.</div>
  </div>;
}
