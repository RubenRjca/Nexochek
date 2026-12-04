import { errorResponse, jsonBody, methodNotAllowed, noStore, requireAuth, stringValue, type ApiRequest, type ApiResponse } from '../../api-lib/payments';

export default async function handler(request: ApiRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'POST') return methodNotAllowed(response, 'POST');
  const auth = await requireAuth(request, response);
  if (!auth) return;
  const body = jsonBody(request);
  const orderId = stringValue(body?.orderId, 36);
  const reference = stringValue(body?.reference, 160);
  const phone = stringValue(body?.phone, 40) || null;
  if (!orderId || !reference) return errorResponse(response, 400, 'Indica la orden y el ID de operación.');

  try {
    const { data, error } = await auth.client.rpc('nexochek_submit_payment_reference', {
      p_order_id: orderId,
      p_reference: reference,
      p_phone: phone,
    });
    if (error) {
      console.error('Payment reference submission failed', error.code || 'unknown');
      return errorResponse(response, error.code === '42501' ? 403 : 400, 'No pudimos vincular el ID de operación. Revisa la orden y el dato ingresado.');
    }
    return response.status(200).json({ order: data });
  } catch {
    return errorResponse(response, 503, 'No pudimos vincular el ID de operación. Inténtalo de nuevo.');
  }
}
