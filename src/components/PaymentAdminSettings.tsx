import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Check, Clock3, RefreshCw, Save, ShieldCheck, WalletCards } from 'lucide-react';
import { supabase } from '../lib/supabase';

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

type ReviewOrder = {
  id: string;
  user_id: string;
  plan_id: string;
  pass_days: number;
  provider: 'ubii' | 'airtm';
  payment_method: string;
  country: string;
  price_usd: number | string;
  amount_due: number | string;
  currency: string;
  provider_reference: string | null;
  phone_last4: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
};

type ApiResult<T> = { data?: T; error?: string };

async function accessToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || null;
}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<ApiResult<T>> {
  const token = await accessToken();
  if (!token) return { error: 'Inicia sesión con una cuenta habilitada.' };
  try {
    const response = await fetch(path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    });
    const result = await response.json() as T | { error?: string };
    if (!response.ok) return { error: result && typeof result === 'object' && 'error' in result && typeof result.error === 'string' ? result.error : 'No pudimos completar la solicitud.' };
    return { data: result as T };
  } catch {
    return { error: 'No pudimos conectar con el servidor.' };
  }
}

function rateInput(value: number) {
  return Number.isFinite(value) ? String(value) : '';
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function methodName(order: ReviewOrder) {
  if (order.payment_method === 'ubii_c2p') return 'Ubii · Pago Móvil / C2P';
  if (order.payment_method === 'ubii_card') return 'Ubii · Tarjeta internacional';
  return 'Airtm';
}

export function PaymentAdminSettings() {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [rates, setRates] = useState({ VE: '', CO: '', PE: '' });
  const [airtmUsername, setAirtmUsername] = useState('');
  const [airtmLink, setAirtmLink] = useState('');
  const [enabled, setEnabled] = useState({ ubii: false, binance: false, airtm: false });
  const [orders, setOrders] = useState<ReviewOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmingId, setConfirmingId] = useState('');
  const [message, setMessage] = useState('');
  const [reviewMessage, setReviewMessage] = useState('');

  const loadOrders = useCallback(async () => {
    const result = await api<{ orders: ReviewOrder[] }>('/api/payments/admin/orders');
    if (result.error) {
      setReviewMessage(result.error);
      return;
    }
    setOrders(result.data?.orders || []);
    setReviewMessage('');
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const result = await api<PaymentConfig>('/api/payments/config');
      if (!active) return;
      if (result.error || !result.data) {
        setConfig(null);
        setLoading(false);
        return;
      }
      const current = result.data;
      setConfig(current);
      if (current.is_admin) {
        const fx = current.fx_rates || {};
        setRates({ VE: rateInput(Number(fx.VE)), CO: rateInput(Number(fx.CO)), PE: rateInput(Number(fx.PE)) });
        setAirtmUsername(current.airtm_username || '');
        setAirtmLink(current.airtm_link || '');
        setEnabled({ ubii: current.ubii_enabled, binance: current.binance_enabled, airtm: current.airtm_enabled });
      }
      setLoading(false);
      if (current.is_admin) await loadOrders();
    };
    void load();
    return () => { active = false; };
  }, [loadOrders]);

  if (loading || !config?.is_admin) return null;

  const refreshOrders = async () => {
    setRefreshing(true);
    await loadOrders();
    setRefreshing(false);
  };

  const save = async () => {
    const fxRates = Object.fromEntries((['VE', 'CO', 'PE'] as const).map((country) => [country, Number(rates[country].trim().replace(',', '.'))]));
    if (Object.values(fxRates).some((rate) => !Number.isFinite(rate) || rate <= 0)) {
      setMessage('Ingresa tasas mayores que cero para VE, CO y PE.');
      return;
    }
    setSaving(true);
    setMessage('');
    const result = await api<{ saved: boolean }>('/api/payments/settings', 'POST', {
      fxRates,
      airtmUsername,
      airtmLink,
      binanceUsdtAddress: config.binance_usdt_address,
      binanceNetwork: config.binance_network,
      binancePaymentLink: config.binance_payment_link,
      ubiiEnabled: enabled.ubii,
      binanceEnabled: enabled.binance,
      airtmEnabled: enabled.airtm,
    });
    setSaving(false);
    setMessage(result.error || (result.data?.saved ? 'Cambios guardados en NexoCheck.' : 'No se confirmaron los cambios.'));
    if (!result.error && result.data?.saved) {
      setConfig({ ...config, fx_rates: fxRates, airtm_username: airtmUsername || null, airtm_link: airtmLink || null,
        ubii_enabled: enabled.ubii, binance_enabled: enabled.binance, airtm_enabled: enabled.airtm });
    }
  };

  const confirmOrder = async (order: ReviewOrder) => {
    const paymentRef = order.provider_reference
      ? `la referencia ${order.provider_reference}`
      : 'el pago sin referencia registrada';
    if (!window.confirm(`Confirma que verificaste ${paymentRef} por ${Number(order.amount_due).toFixed(2)} ${order.currency} en el portal del proveedor. Solo entonces se acreditarán ${order.pass_days} días.`)) return;
    setConfirmingId(order.id);
    setReviewMessage('');
    const result = await api('/api/payments/admin/confirm', 'POST', { orderId: order.id });
    setConfirmingId('');
    setReviewMessage(result.error || 'Pago confirmado y pase acreditado por el servidor.');
    if (!result.error) await loadOrders();
  };

  return <section className="panel settings-card payment-admin-card" id="payment-admin">
    <div className="settings-section-heading">
      <div className="settings-section-icon settings-icon-mint"><ShieldCheck size={17} /></div>
      <div><h2>Pagos · administración</h2><p>Tasas, datos de Airtm y revisión de pagos manuales.</p></div>
      <span className="settings-lock"><ShieldCheck size={14} /> acceso restringido</span>
    </div>
    <div className="payment-admin-grid">
      {(['VE', 'CO', 'PE'] as const).map((country) => <label className="field-group" key={country}>
        <span>Tasa local · {country}</span>
        <div className="settings-currency-input"><span>{country === 'VE' ? 'VES' : country === 'CO' ? 'COP' : 'PEN'}</span><input inputMode="decimal" value={rates[country]} onChange={(event) => setRates({ ...rates, [country]: event.target.value })} aria-label={`Tasa de cambio para ${country}`} /></div>
      </label>)}
    </div>
    <div className="settings-form-grid two-settings-cols payment-admin-airtm">
      <div className="field-group"><label htmlFor="payment-airtm-user">Usuario de Airtm</label><input id="payment-airtm-user" value={airtmUsername} maxLength={120} onChange={(event) => setAirtmUsername(event.target.value)} placeholder="@usuario" /></div>
      <div className="field-group"><label htmlFor="payment-airtm-link">Enlace de Airtm</label><input id="payment-airtm-link" value={airtmLink} maxLength={500} onChange={(event) => setAirtmLink(event.target.value)} placeholder="https://airtm.me/..." /></div>
    </div>
    <div className="payment-provider-switches" aria-label="Medios habilitados">
      <label title="Ubii permanece bloqueado en producción hasta validar el contrato de checkout y conciliación."><input type="checkbox" checked={enabled.ubii} disabled onChange={(event) => setEnabled({ ...enabled, ubii: event.target.checked })} /> Ubii · pendiente de validación</label>
      <label><input type="checkbox" checked={enabled.binance} onChange={(event) => setEnabled({ ...enabled, binance: event.target.checked })} /> Binance Pay</label>
      <label><input type="checkbox" checked={enabled.airtm} onChange={(event) => setEnabled({ ...enabled, airtm: event.target.checked })} /> Airtm</label>
    </div>
    <div className="settings-inline-notice payment-sandbox-note"><ShieldCheck size={14} />{config.sandbox_mode ? 'Modo sandbox activo. No se envían cobros ni se acreditan órdenes de prueba.' : 'Modo producción: solo confirmaciones verificadas del servidor pueden activar pases.'} La clave de modo no se cambia desde el cliente. Ubii seguirá bloqueado en producción hasta validar el contrato y su conciliación.</div>
    <div className="payment-admin-footer"><span>{message && <span role="status">{message}</span>}</span><button className="button button-primary button-small" type="button" onClick={() => { void save(); }} disabled={saving}>{saving ? <RefreshCw size={14} className="spin" /> : <Save size={14} />}{saving ? 'Guardando…' : 'Guardar ajustes'}</button></div>

    <div className="payment-review-heading"><div><h3><WalletCards size={16} /> Pagos manuales por confirmar</h3><p>Compara la referencia de pago con el proveedor antes de aprobar.</p></div><button className="icon-button" type="button" aria-label="Actualizar órdenes pendientes" onClick={() => { void refreshOrders(); }} disabled={refreshing}>{refreshing ? <RefreshCw size={15} className="spin" /> : <RefreshCw size={15} />}</button></div>
    {reviewMessage && <p className="payment-admin-message" role="status">{reviewMessage}</p>}
    {orders.length ? <div className="payment-review-list">{orders.map((order) => <article className="payment-review-order" key={order.id}>
      <div className="payment-review-main"><span className="payment-review-mark"><Clock3 size={15} /></span><div><strong>{methodName(order)} · {order.pass_days} días</strong><span>{Number(order.amount_due).toFixed(2)} {order.currency} · {order.country} · {formatDate(order.updated_at)}</span><code>Referencia: {order.provider_reference || 'Sin referencia'}</code>{order.phone_last4 && <small>Teléfono termina en {order.phone_last4}</small>}</div></div>
      <button className="button button-soft button-small" type="button" onClick={() => { void confirmOrder(order); }} disabled={confirmingId === order.id}>{confirmingId === order.id ? <RefreshCw size={13} className="spin" /> : <BadgeCheck size={13} />}{confirmingId === order.id ? 'Verificando…' : 'Confirmar pago'}</button>
    </article>)}</div> : <div className="payment-review-empty"><Check size={15} /> No hay pagos manuales pendientes de revisión.</div>}
    <p className="payment-admin-footnote">NexoCheck vuelve a comprobar en el servidor la orden, su monto, moneda, vencimiento y referencia; el navegador nunca puede acreditar días.</p>
  </section>;
}
