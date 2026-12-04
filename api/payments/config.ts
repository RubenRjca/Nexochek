import { errorResponse, methodNotAllowed, noStore, requireAuth, type ApiRequest, type ApiResponse } from '../../api-lib/payments';

export default async function handler(request: ApiRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'GET') return methodNotAllowed(response, 'GET');
  const auth = await requireAuth(request, response);
  if (!auth) return;

  try {
    const { data, error } = await auth.client.rpc('nexochek_get_payment_config');
    if (error) {
      console.error('Payment config lookup failed', error.code || 'unknown');
      return errorResponse(response, 503, 'No pudimos cargar los medios de pago. Inténtalo de nuevo.');
    }
    return response.status(200).json(data);
  } catch {
    return errorResponse(response, 503, 'No pudimos cargar los medios de pago. Inténtalo de nuevo.');
  }
}
