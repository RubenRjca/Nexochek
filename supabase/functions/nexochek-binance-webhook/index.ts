import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Json = Record<string, unknown>;
type Certificate = { certSerial: string; certPublic: string };
type Cache = { fetchedAt: number; certificates: Map<string, string> };

const encoder = new TextEncoder();
const caches = new Map<'new' | 'legacy', Cache>();

function respond(status: number, returnCode: 'SUCCESS' | 'FAIL', returnMessage: string | null) {
  return new Response(JSON.stringify({ returnCode, returnMessage }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

function record(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null;
}

function hex(value: Uint8Array) {
  return Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function decodeBase64(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function hmacSha512(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
  return hex(bytes).toUpperCase();
}

async function queryCertificates(kind: 'new' | 'legacy') {
  const apiKey = Deno.env.get('BINANCE_PAY_API_KEY') || '';
  const apiSecret = Deno.env.get('BINANCE_PAY_SECRET') || '';
  const apiBase = Deno.env.get('BINANCE_PAY_API_BASE_URL') || 'https://bpay.binanceapi.com';
  if (!apiKey || !apiSecret || !binanceApiBase(apiBase)) throw new Error('Binance Pay API credentials are missing');
  const timestamp = String(Date.now());
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const body = '{}';
  const signature = await hmacSha512(apiSecret, `${timestamp}\n${nonce}\n${body}\n`);
  const path = kind === 'new' ? '/binancepay/openapi/certificates-new' : '/binancepay/openapi/certificates';
  const response = await fetch(`${new URL(apiBase).origin}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'BinancePay-Timestamp': timestamp,
      'BinancePay-Nonce': nonce,
      'BinancePay-Certificate-SN': apiKey,
      'BinancePay-Signature': signature,
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Binance certificate request failed');
  const raw = await response.text();
  if (raw.length > 64000) throw new Error('Invalid Binance certificate response');
  const result = record(JSON.parse(raw));
  const data = result?.data;
  const dataRecord = record(data);
  const list = Array.isArray(data)
    ? data
    : Array.isArray(dataRecord?.certificates) ? dataRecord.certificates : [];
  if (result?.status !== 'SUCCESS' || list.length === 0) throw new Error('Binance certificates are unavailable');
  const certificates = new Map<string, string>();
  for (const row of list) {
    const certificate = record(row) as Partial<Certificate> | null;
    if (typeof certificate?.certSerial === 'string' && typeof certificate.certPublic === 'string' && certificate.certPublic.length < 12000) {
      certificates.set(certificate.certSerial.toUpperCase(), certificate.certPublic.replace(/\\n/g, '\n'));
    }
  }
  if (!certificates.size) throw new Error('Binance certificates are invalid');
  caches.set(kind, { fetchedAt: Date.now(), certificates });
  return certificates;
}

async function findCertificate(kind: 'new' | 'legacy', serial: string) {
  const cached = caches.get(kind);
  const age = cached ? Date.now() - cached.fetchedAt : Number.POSITIVE_INFINITY;
  if (cached && age < 24 * 60 * 60 * 1000) {
    const current = cached.certificates.get(serial.toUpperCase());
    if (current) return current;
    if (age < 60_000) return null;
  }
  const refreshed = await queryCertificates(kind);
  return refreshed.get(serial.toUpperCase()) || null;
}

function binanceApiBase(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'bpay.binanceapi.com' && !url.username && !url.password;
  } catch { return false; }
}

async function verifyRsa(publicPem: string, rawBody: string, timestamp: string, nonce: string, signature: string) {
  const base64 = publicPem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s/g, '');
  const keyBytes = decodeBase64(base64);
  const key = await crypto.subtle.importKey('spki', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signedData = encoder.encode(`${timestamp}\n${nonce}\n${rawBody}\n`);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decodeBase64(signature), signedData);
}

function orderIdFromTradeNumber(value: string) {
  if (!/^[a-f0-9]{32}$/i.test(value)) return null;
  const id = value.toLowerCase();
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return respond(405, 'FAIL', 'Method not allowed');
  let rawBody = '';
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > 64000) return respond(413, 'FAIL', 'Invalid webhook body');
    rawBody = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return respond(400, 'FAIL', 'Invalid webhook body');
  }

  const timestamp = request.headers.get('BinancePay-Timestamp') || '';
  const nonce = request.headers.get('BinancePay-Nonce') || '';
  const newSerial = request.headers.get('BinancePay-Certificate-SN-New') || '';
  const newSignature = request.headers.get('BinancePay-Signature-New') || '';
  const legacySerial = request.headers.get('BinancePay-Certificate-SN') || '';
  const legacySignature = request.headers.get('BinancePay-Signature') || '';
  const usingNewSignature = Boolean(newSerial || newSignature);
  const serial = usingNewSignature ? newSerial : legacySerial;
  const signature = usingNewSignature ? newSignature : legacySignature;
  if (!timestamp || !nonce || !serial || !signature || !/^\d{13}$/.test(timestamp) || !/^[a-z0-9]{32}$/i.test(nonce)) {
    return respond(400, 'FAIL', 'Invalid webhook headers');
  }
  const timestampMs = Number(timestamp);
  if (!Number.isSafeInteger(timestampMs) || Math.abs(Date.now() - timestampMs) > 5 * 60 * 1000) {
    return respond(400, 'FAIL', 'Stale webhook timestamp');
  }

  let payload: Json | null;
  try { payload = record(JSON.parse(rawBody)); } catch { payload = null; }
  if (!payload) return respond(400, 'FAIL', 'Invalid webhook JSON');
  try {
    const publicKey = await findCertificate(usingNewSignature ? 'new' : 'legacy', serial);
    if (!publicKey || !await verifyRsa(publicKey, rawBody, timestamp, nonce, signature)) {
      return respond(401, 'FAIL', 'Signature verification failed');
    }
  } catch (error) {
    console.error('Binance webhook verification unavailable', error instanceof Error ? error.message : 'unknown');
    return respond(503, 'FAIL', 'Signature verification unavailable');
  }

  if (payload.bizType !== 'PAY' || payload.bizStatus !== 'PAY_SUCCESS') return respond(200, 'SUCCESS', null);
  let paymentData: Json | null = null;
  if (typeof payload.data === 'string') {
    try { paymentData = record(JSON.parse(payload.data)); } catch { paymentData = null; }
  } else {
    paymentData = record(payload.data);
  }
  const tradeNo = typeof paymentData?.merchantTradeNo === 'string' ? paymentData.merchantTradeNo : '';
  const orderId = orderIdFromTradeNumber(tradeNo);
  const amount = Number(paymentData?.totalFee);
  const currency = typeof paymentData?.currency === 'string' ? paymentData.currency.toUpperCase() : '';
  const providerReference = typeof paymentData?.transactionId === 'string'
    ? paymentData.transactionId
    : typeof payload.bizIdStr === 'string' ? payload.bizIdStr : '';
  if (!orderId || !Number.isFinite(amount) || amount <= 0 || currency !== 'USDT' || !providerReference || providerReference.length > 160) {
    return respond(400, 'FAIL', 'Invalid paid-order details');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceKey) return respond(503, 'FAIL', 'Payment confirmation is not configured');
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const eventDigest = await crypto.subtle.digest('SHA-256', encoder.encode(rawBody));
  const eventId = `binance:${hex(new Uint8Array(eventDigest))}`;
  const { error } = await admin.rpc('nexochek_confirm_payment_order', {
    p_order_id: orderId,
    p_provider: 'binance',
    p_amount: amount,
    p_currency: currency,
    p_provider_reference: providerReference,
    p_provider_event_id: eventId,
  });
  if (error) {
    console.error('Binance paid-order confirmation failed', error.code || 'unknown');
    return respond(500, 'FAIL', 'Payment confirmation failed');
  }
  return respond(200, 'SUCCESS', null);
});
