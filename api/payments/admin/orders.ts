import { callPaymentServer, errorResponse, methodNotAllowed, noStore, requireAuth, type ApiRequest, type ApiResponse } from '../../../api-lib/payments';

export default async function handler(request: ApiRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'GET') return methodNotAllowed(response, 'GET');
  const auth = await requireAuth(request, response);
  if (!auth) return;
  const result = await callPaymentServer(auth.token, { action: 'admin_orders' });
  if (result.status === 401) return errorResponse(response, 401, 'La sesión expiró. Inicia sesión nuevamente.');
  if (result.status === 403) return errorResponse(response, 403, 'Se requiere el rol de administración de pagos.');
  return response.status(result.status).json(result.data);
}
