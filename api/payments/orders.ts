import { errorResponse, jsonBody, methodNotAllowed, noStore, requireAuth, stringValue, type ApiRequest, type ApiResponse } from '../../api-lib/payments';

const orderColumns = 'id,user_id,plan_id,pass_days,provider,payment_method,country,price_usd,amount_due,currency,fx_rate,environment,status,provider_reference,phone_last4,paid_at,expires_at,gateway_metadata,created_at,updated_at';

export default async function handler(request: ApiRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'GET' && request.method !== 'POST') return methodNotAllowed(response, 'GET, POST');
  const auth = await requireAuth(request, response);
  if (!auth) return;

  if (request.method === 'GET') {
    try {
      const { data, error } = await auth.client.from('payment_orders')
        .select(orderColumns)
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) {
        console.error('Payment order list failed', error.code || 'unknown');
        return errorResponse(response, 503, 'No pudimos cargar tus órdenes de pago.');
      }
      return response.status(200).json({ orders: data || [] });
    } catch {
      return errorResponse(response, 503, 'No pudimos cargar tus órdenes de pago.');
    }
  }

  const body = jsonBody(request);
  const planId = stringValue(body?.planId, 80);
  const provider = stringValue(body?.provider, 20);
  const paymentMethod = stringValue(body?.paymentMethod, 30);
  if (!planId || provider !== 'airtm' || paymentMethod !== 'airtm') {
    return errorResponse(response, 400, 'Usa el flujo seguro de la pasarela seleccionada para crear la orden.');
  }

  try {
    const { data, error } = await auth.client.rpc('nexochek_create_payment_order', {
      p_plan_id: planId,
      p_provider: provider,
      p_payment_method: paymentMethod,
    });
    if (error) {
      console.error('Payment order creation failed', error.code || 'unknown');
      return errorResponse(response, error.code === '42501' ? 403 : 400, 'No pudimos crear la orden. Verifica el plan, el país y tu sesión.');
    }
    return response.status(201).json({ order: data });
  } catch {
    return errorResponse(response, 503, 'No pudimos crear la orden. Inténtalo de nuevo.');
  }
}
