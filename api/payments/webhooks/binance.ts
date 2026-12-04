import { readRawBody, errorResponse, methodNotAllowed, noStore, type ApiRequest, type ApiResponse } from '../../../api-lib/payments';

interface RawRequest extends ApiRequest, AsyncIterable<Uint8Array | string> {}

export const config = { api: { bodyParser: false } };

function header(request: ApiRequest, name: string) {
  const value = request.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] || '' : value || '';
}

export default async function handler(request: RawRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'POST') return methodNotAllowed(response, 'POST');
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return errorResponse(response, 503, 'La confirmación del proveedor no está configurada.');
  let functionBase: string;
  try {
    const parsedUrl = new URL(supabaseUrl);
    if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password) throw new Error('Unsafe URL');
    functionBase = parsedUrl.origin;
  } catch {
    return errorResponse(response, 503, 'La URL segura del servicio de confirmación no está configurada.');
  }

  let body: Uint8Array;
  try { body = await readRawBody(request, 64000); }
  catch { return response.status(400).json({ returnCode: 'FAIL', returnMessage: 'Invalid webhook body' }); }

  const headers = new Headers({ apikey: anonKey, 'Content-Type': 'application/json' });
  for (const name of [
    'binancepay-timestamp', 'binancepay-nonce',
    'binancepay-certificate-sn', 'binancepay-signature',
    'binancepay-certificate-sn-new', 'binancepay-signature-new',
  ]) {
    const value = header(request, name);
    if (value) headers.set(name, value);
  }

  try {
    const result = await fetch(`${functionBase}/functions/v1/nexochek-binance-webhook`, {
      method: 'POST', headers, body, signal: AbortSignal.timeout(15000),
    });
    const raw = await result.text();
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch { payload = { returnCode: 'FAIL', returnMessage: 'Invalid verifier response' }; }
    return response.status(result.status).json(payload);
  } catch {
    return response.status(503).json({ returnCode: 'FAIL', returnMessage: 'Signature verification service is unavailable' });
  }
}
