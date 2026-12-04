import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Json = Record<string, unknown>;
type PaymentOrder = {
  id: string;
  user_id: string;
  plan_id: string;
  pass_days: number;
  provider: 'ubii' | 'binance' | 'airtm';
  payment_method: 'ubii_card' | 'ubii_c2p' | 'binance_usdt' | 'airtm';
  country: 'VE' | 'CO' | 'PE';
  price_usd: number | string;
  amount_due: number | string;
  currency: string;
  environment: 'sandbox' | 'production';
  status: string;
  provider_reference: string | null;
  expires_at: string;
};

const encoder = new TextEncoder();
const jsonHeaders = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function record(value: unknown): Json | null {
  if (Array.isArray(value)) return record(value[0]);
  return value && typeof value === 'object' ? value as Json : null;
}

function text(value: unknown, max = 200) {
  return typeof value === 'string' && value.length <= max ? value.trim() : '';
}

function httpsUrl(value: unknown, max = 512): value is string {
  if (typeof value !== 'string' || value.length > max) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

function binanceApiBase(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'bpay.binanceapi.com' && !url.username && !url.password;
  } catch { return false; }
}

function serviceClient() {
  const url = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function getPaymentConfig(client: SupabaseClient) {
  const { data, error } = await client.rpc('nexochek_get_payment_config');
  const config = record(data);
  return error || !config ? null : config;
}

async function createOrder(client: SupabaseClient, userId: string, planId: string, provider: string, paymentMethod: string) {
  const { data, error } = await client.rpc('nexochek_create_payment_order', {
    p_plan_id: planId,
    p_provider: provider,
    p_payment_method: paymentMethod,
  });
  const order = record(data) as unknown as PaymentOrder | null;
  if (error || !order || order.user_id !== userId || !order.id) return { order: null, error };
  return { order, error: null };
}

async function storeGatewayOrder(
  admin: SupabaseClient,
  order: PaymentOrder,
  provider: 'ubii' | 'binance',
  providerReference: string,
  gatewayMetadata: Json,
) {
  return admin.rpc('nexochek_store_payment_gateway_order', {
    p_order_id: order.id,
    p_user_id: order.user_id,
    p_provider: provider,
    p_provider_reference: providerReference,
    p_gateway_metadata: gatewayMetadata,
  });
}

async function failOrder(admin: SupabaseClient, orderId: string, failureCode: string) {
  await admin.rpc('nexochek_fail_payment_order', { p_order_id: orderId, p_failure_code: failureCode });
}

async function hmacSha512(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
  return Array.from(signed, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

async function binanceRequest(apiBase: string, apiKey: string, apiSecret: string, path: string, body: Json) {
  const serialized = JSON.stringify(body);
  const timestamp = String(Date.now());
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const signature = await hmacSha512(apiSecret, `${timestamp}\n${nonce}\n${serialized}\n`);
  const response = await fetch(`${new URL(apiBase).origin}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'BinancePay-Timestamp': timestamp,
      'BinancePay-Nonce': nonce,
      'BinancePay-Certificate-SN': apiKey,
      'BinancePay-Signature': signature,
    },
    body: serialized,
    signal: AbortSignal.timeout(12000),
  });
  const raw = await response.text();
  if (raw.length > 32000) throw new Error('Provider response is too large');
  let result: Json | null = null;
  try { result = record(JSON.parse(raw)); } catch { result = null; }
  return { ok: response.ok, result };
}

async function handleBinanceCheckout(client: SupabaseClient, user: { id: string }, input: Json, config: Json) {
  const planId = text(input.planId, 80);
  if (!planId) return respond(400, { error: 'Selecciona un pase disponible.' });
  const sandbox = config.sandbox_mode === true;
  if (!sandbox && config.binance_enabled !== true) return respond(403, { error: 'Binance Pay aún no está habilitado para pagos de producción.' });
  const apiKey = Deno.env.get('BINANCE_PAY_API_KEY') || '';
  const apiSecret = Deno.env.get('BINANCE_PAY_SECRET') || '';
  const apiBase = Deno.env.get('BINANCE_PAY_API_BASE_URL') || 'https://bpay.binanceapi.com';
  const publicUrlValue = Deno.env.get('NEXOCHEK_PUBLIC_URL') || 'https://nexochek.vercel.app';
  if (!sandbox && (!apiKey || !apiSecret || !binanceApiBase(apiBase) || !httpsUrl(publicUrlValue))) {
    return respond(503, { error: 'Binance Pay necesita credenciales de servidor y una URL pública HTTPS antes de iniciar pagos.' });
  }
  const admin = sandbox ? null : serviceClient();
  if (!sandbox && !admin) return respond(503, { error: 'La pasarela requiere una clave de servidor configurada antes de aceptar pagos.' });

  const created = await createOrder(client, user.id, planId, 'binance', 'binance_usdt');
  if (!created.order) return respond(created.error?.code === '42501' ? 403 : 400, { error: 'No pudimos crear la orden USDT. Verifica el plan y tu sesión.' });
  const order = created.order;
  if (sandbox) return respond(201, {
    order,
    sandbox: true,
    checkoutUrl: null,
    message: 'Orden de prueba creada. El modo sandbox no envía datos a Binance ni realiza cobros.',
  });

  try {
    const merchantTradeNo = order.id.replace(/-/g, '');
    const origin = new URL(publicUrlValue).origin;
    const supabaseUrlValue = Deno.env.get('SUPABASE_URL') || '';
    if (!httpsUrl(supabaseUrlValue)) {
      await failOrder(admin!, order.id, 'INVALID_WEBHOOK_BASE_URL');
      return respond(503, { error: 'La URL segura del webhook de pago no está configurada.' });
    }
    const webhookUrl = `${new URL(supabaseUrlValue).origin}/functions/v1/nexochek-binance-webhook`;
    const returnUrl = `${origin}/app/activate?order=${encodeURIComponent(order.id)}`;
    const cancelUrl = `${origin}/app/activate?cancelled=${encodeURIComponent(order.id)}`;
    const payload: Json = {
      env: { terminalType: 'WEB' },
      merchantTradeNo,
      orderAmount: Number(order.amount_due).toFixed(2),
      currency: 'USDT',
      description: `Nexochek · Pase de ${order.pass_days} días`,
      goodsDetails: [{
        goodsType: '02',
        goodsCategory: 'Z000',
        referenceGoodsId: order.plan_id,
        goodsName: `Pase Nexochek ${order.pass_days} dias`,
        goodsDetail: `Acceso por ${order.pass_days} dias`,
      }],
      orderExpireTime: new Date(order.expires_at).getTime(),
      returnUrl,
      cancelUrl,
      webhookUrl,
    };
    const { ok, result } = await binanceRequest(apiBase, apiKey, apiSecret, '/binancepay/openapi/v3/order', payload);
    const gatewayData = record(result?.data);
    const checkoutUrl = gatewayData?.checkoutUrl;
    const prepayId = text(gatewayData?.prepayId, 160);
    if (!ok || result?.status !== 'SUCCESS' || !prepayId || !httpsUrl(checkoutUrl)) {
      await failOrder(admin!, order.id, 'BINANCE_CHECKOUT_FAILED');
      return respond(502, { error: 'Binance Pay no pudo generar el checkout. No se activó el pase.' });
    }
    const metadata: Json = { checkout_url: checkoutUrl, prepay_id: prepayId };
    if (httpsUrl(gatewayData?.qrcodeLink)) metadata.qrcode_link = gatewayData.qrcodeLink;
    if (typeof gatewayData?.qrContent === 'string' && gatewayData.qrContent.length <= 512) metadata.qr_content = gatewayData.qrContent;
    const { data, error } = await storeGatewayOrder(admin!, order, 'binance', prepayId, metadata);
    const savedOrder = record(data);
    if (error || !savedOrder) {
      console.error('Binance checkout persistence failed', error?.code || 'unknown');
      return respond(503, { error: 'El checkout se creó, pero no pudimos vincularlo a la orden. Contacta a soporte antes de volver a pagar.' });
    }
    return respond(201, { order: savedOrder, sandbox: false, checkoutUrl });
  } catch (error) {
    await failOrder(admin!, order.id, 'BINANCE_NETWORK_ERROR');
    console.error('Binance checkout failed', error instanceof Error ? error.message : 'unknown');
    return respond(502, { error: 'No pudimos conectar con Binance Pay. No se activó el pase; inténtalo de nuevo.' });
  }
}

async function handleUbiiCheckout(client: SupabaseClient, user: { id: string }, input: Json, config: Json) {
  const planId = text(input.planId, 80);
  const paymentMethod = text(input.paymentMethod, 30);
  if (!planId || (paymentMethod !== 'ubii_card' && paymentMethod !== 'ubii_c2p')) return respond(400, { error: 'Selecciona un plan y un método Ubii válido.' });
  const sandbox = config.sandbox_mode === true;
  if (!sandbox && config.ubii_enabled !== true) return respond(403, { error: 'Ubii aún no está habilitado para pagos de producción.' });
  if (!sandbox && Deno.env.get('UBII_CONTRACT_VERIFIED') !== 'true') {
    return respond(503, { error: 'Ubii seguirá bloqueado en producción hasta validar el contrato de checkout y la conciliación de referencias.' });
  }
  const endpoint = Deno.env.get('UBII_PAYMENT_LINK_URL') || '';
  const clientId = Deno.env.get('UBII_CLIENT_ID') || '';
  const clientDomain = Deno.env.get('UBII_CLIENT_DOMAIN') || '';
  const apiKey = paymentMethod === 'ubii_c2p' ? Deno.env.get('UBII_API_KEY_C2P') || '' : Deno.env.get('UBII_API_KEY_TDCI') || '';
  if (!sandbox && (!httpsUrl(endpoint) || !clientId || !clientDomain || !apiKey)) {
    return respond(503, { error: 'La conexión de Ubii necesita sus credenciales de servidor antes de iniciar el pago.' });
  }
  const admin = sandbox ? null : serviceClient();
  if (!sandbox && !admin) return respond(503, { error: 'La pasarela requiere una clave de servidor configurada antes de aceptar pagos.' });

  const created = await createOrder(client, user.id, planId, 'ubii', paymentMethod);
  if (!created.order) return respond(created.error?.code === '42501' ? 403 : 400, { error: 'No pudimos crear la orden Ubii. Verifica el plan y el país de tu cuenta.' });
  const order = created.order;
  if (sandbox) return respond(201, {
    order,
    sandbox: true,
    checkoutUrl: null,
    message: 'Orden de prueba creada. El modo sandbox no envía datos a Ubii ni realiza cobros.',
  });

  try {
    const orderNumber = order.id.replace(/-/g, '');
    const payload = {
      order: orderNumber,
      mbs: Number(order.amount_due).toFixed(2),
      mds: Number(order.price_usd).toFixed(2),
      concept: `Nexochek · Pase ${order.pass_days} días`,
      expiration_date: new Date(order.expires_at).toISOString().slice(0, 19).replace('T', ' '),
      method: paymentMethod === 'ubii_c2p' ? 'C2P' : 'TDCI',
    };
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CLIENT-ID': clientId,
        'X-CLIENT-DOMAIN': clientDomain,
        'X-CLIENT-CHANNEL': 'BTN-LINK',
        'X-API-KEY': apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });
    const raw = await response.text();
    if (raw.length > 32000) throw new Error('Ubii response is too large');
    const gatewayResult = record(JSON.parse(raw));
    const checkoutUrl = gatewayResult?.btn_url;
    if (!response.ok || gatewayResult?.R !== '0' || !httpsUrl(checkoutUrl)) {
      await failOrder(admin!, order.id, 'UBII_CHECKOUT_FAILED');
      return respond(502, { error: 'Ubii no pudo generar el enlace seguro. No se activó el pase ni se procesó el pago.' });
    }
    const { data, error } = await storeGatewayOrder(admin!, order, 'ubii', orderNumber, { checkout_url: checkoutUrl });
    const savedOrder = record(data);
    if (error || !savedOrder) {
      console.error('Ubii checkout persistence failed', error?.code || 'unknown');
      return respond(503, { error: 'El enlace de Ubii se generó, pero no pudimos guardarlo en la orden. Contacta a soporte antes de volver a pagar.' });
    }
    return respond(201, { order: savedOrder, sandbox: false, checkoutUrl });
  } catch (error) {
    await failOrder(admin!, order.id, 'UBII_NETWORK_ERROR');
    console.error('Ubii checkout failed', error instanceof Error ? error.message : 'unknown');
    return respond(502, { error: 'No pudimos conectar con Ubii. No se activó el pase; inténtalo de nuevo.' });
  }
}

async function handleAdminOrders(config: Json) {
  if (config.is_admin !== true) return respond(403, { error: 'Se requiere el rol de administración de pagos.' });
  const admin = serviceClient();
  if (!admin) return respond(503, { error: 'La revisión de pagos no está configurada en el servidor.' });
  const { data, error } = await admin.from('payment_orders')
    .select('id,user_id,plan_id,pass_days,provider,payment_method,country,price_usd,amount_due,currency,provider_reference,phone_last4,expires_at,created_at,updated_at')
    .in('provider', ['airtm', 'ubii'])
    .eq('environment', 'production')
    .eq('status', 'submitted')
    .order('updated_at', { ascending: true })
    .limit(100);
  if (error) {
    console.error('Manual payment review list failed', error.code || 'unknown');
    return respond(503, { error: 'No pudimos cargar las órdenes pendientes de revisión.' });
  }
  return respond(200, { orders: data || [] });
}

async function sha256Hex(value: string) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function handleAdminConfirm(user: { id: string }, input: Json, config: Json) {
  if (config.is_admin !== true) return respond(403, { error: 'Se requiere el rol de administración de pagos.' });
  const orderId = text(input.orderId, 36);
  if (!orderId) return respond(400, { error: 'Indica la orden que verificaste.' });
  const admin = serviceClient();
  if (!admin) return respond(503, { error: 'La revisión de pagos no está configurada en el servidor.' });
  const { data, error } = await admin.from('payment_orders')
    .select('id,provider,payment_method,provider_reference,amount_due,currency,status,environment')
    .eq('id', orderId)
    .maybeSingle();
  const order = data as PaymentOrder | null;
  if (error || !order) return respond(404, { error: 'No encontramos esa orden de pago.' });
  if (order.environment !== 'production' || order.status !== 'submitted' || !order.provider_reference
    || (order.provider === 'airtm' && order.payment_method !== 'airtm')
    || (order.provider === 'ubii' && !['ubii_card', 'ubii_c2p'].includes(order.payment_method))) {
    return respond(409, { error: 'La orden no está disponible para revisión manual.' });
  }
  const eventId = `${order.provider}:${await sha256Hex(`${order.id}:${order.provider_reference}`)}`;
  const { data: confirmation, error: confirmError } = await admin.rpc('nexochek_confirm_payment_order', {
    p_order_id: order.id,
    p_provider: order.provider,
    p_amount: Number(order.amount_due),
    p_currency: order.currency,
    p_provider_reference: order.provider_reference,
    p_provider_event_id: eventId,
  });
  if (confirmError) {
    console.error('Manual payment confirmation failed', confirmError.code || 'unknown', user.id);
    return respond(409, { error: 'No se pudo acreditar el pase. Revisa que el pago esté confirmado y la orden siga vigente.' });
  }
  return respond(200, { confirmation });
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return respond(405, { error: 'Method not allowed' });
  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) return respond(401, { error: 'Authentication required' });
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!supabaseUrl || !anonKey) return respond(503, { error: 'Payment server is not configured' });

  let input: Json | null;
  try {
    const contentLength = Number(request.headers.get('content-length') || '0');
    if (contentLength > 16000) return respond(413, { error: 'Request is too large' });
    input = record(await request.json());
  } catch {
    return respond(400, { error: 'Invalid request body' });
  }
  if (!input) return respond(400, { error: 'Invalid request body' });
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return respond(401, { error: 'Session expired' });
  const config = await getPaymentConfig(userClient);
  if (!config) return respond(503, { error: 'Payment configuration is unavailable' });

  try {
    const action = text(input.action, 40);
    if (action === 'binance_checkout') return await handleBinanceCheckout(userClient, authData.user, input, config);
    if (action === 'ubii_checkout') return await handleUbiiCheckout(userClient, authData.user, input, config);
    if (action === 'admin_orders') return await handleAdminOrders(config);
    if (action === 'admin_confirm') return await handleAdminConfirm(authData.user, input, config);
    return respond(400, { error: 'Unsupported payment action' });
  } catch (error) {
    console.error('Payment server request failed', error instanceof Error ? error.message : 'unknown');
    return respond(503, { error: 'No pudimos completar la solicitud de pagos.' });
  }
});
