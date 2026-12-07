import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(payload: unknown): void;
  end(): void;
}

export interface AuthContext {
  client: SupabaseClient;
  user: User;
  token: string;
}

function headerValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

function environment() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url: url.replace(/\/$/, ''), anonKey };
}

export function jsonBody(request: ApiRequest): Record<string, unknown> | null {
  const body = request.body;
  if (body && typeof body === 'object' && !Array.isArray(body) && !(body instanceof Uint8Array)) {
    return body as Record<string, unknown>;
  }
  if (typeof body === 'string') {
    try {
      const parsed: unknown = JSON.parse(body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
    } catch {
      return null;
    }
  }
  return null;
}

export async function requireAuth(request: ApiRequest, response: ApiResponse): Promise<AuthContext | null> {
  const authorization = headerValue(request.headers.authorization);
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  const env = environment();
  if (!token || !env) {
    response.status(401).json({ error: 'Inicia sesión para continuar.' });
    return null;
  }

  const client = createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    response.status(401).json({ error: 'La sesión expiró. Inicia sesión nuevamente.' });
    return null;
  }
  return { client, user: data.user, token };
}

export async function callPaymentServer(token: string, body: Record<string, unknown>) {
  const env = environment();
  if (!env) return { status: 503, data: { error: 'La conexión de pagos no está configurada.' } as unknown };
  try {
    const response = await fetch(`${env.url}/functions/v1/nexochek-payments-server`, {
      method: 'POST',
      headers: {
        apikey: env.anonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const raw = await response.text();
    let data: unknown;
    try { data = JSON.parse(raw); } catch { data = { error: 'La respuesta del servidor de pagos no es válida.' }; }
    return { status: response.status, data };
  } catch {
    return { status: 503, data: { error: 'No pudimos contactar el servicio de pagos.' } as unknown };
  }
}

export async function readRawBody(request: AsyncIterable<Uint8Array | string>, maxBytes = 64000) {
  const chunks: Uint8Array[] = [];
  let length = 0;
  for await (const chunk of request) {
    const bytes = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk;
    length += bytes.byteLength;
    if (length > maxBytes) throw new Error('Request body too large');
    chunks.push(bytes);
  }
  const output = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

export function noStore(response: ApiResponse) {
  response.setHeader('Cache-Control', 'no-store, max-age=0');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
}

export function methodNotAllowed(response: ApiResponse, allowed: string) {
  response.setHeader('Allow', allowed);
  response.status(405).json({ error: 'Método no permitido.' });
}

export function errorResponse(response: ApiResponse, status: number, message: string) {
  response.status(status).json({ error: message });
}

export function stringValue(value: unknown, maxLength = 200) {
  return typeof value === 'string' && value.length <= maxLength ? value.trim() : '';
}

export function requestOrigin(request: ApiRequest) {
  const forwardedHost = headerValue(request.headers['x-forwarded-host']);
  const host = forwardedHost || headerValue(request.headers.host);
  const protocol = headerValue(request.headers['x-forwarded-proto']) || 'https';
  if (!host || !/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(host)) return null;
  return `${protocol === 'http' ? 'http' : 'https'}://${host}`;
}
