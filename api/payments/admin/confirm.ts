import { callPaymentServer, errorResponse, jsonBody, methodNotAllowed, noStore, requireAuth, stringValue, type ApiRequest, type ApiResponse } from '../../../api-lib/payments';

export default async function handler(request: ApiRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'POST') return methodNotAllowed(response, 'POST');
  const auth = await requireAuth(request, response);
  if (!auth) return;
  const body = jsonBody(request);
  const orderId = stringValue(body?.orderId, 36);
  if (!orderId) return errorResponse(response, 400, 'Indica la orden que verificaste.');
  const result = await callPaymentServer(auth.token, { action: 'admin_confirm', orderId });
  if (result.status === 401) return errorResponse(response, 401, 'La sesión expiró. Inicia sesión nuevamente.');
  if (result.status === 403) return errorResponse(response, 403, 'Se requiere el rol de administración de pagos.');
  return response.status(result.status).json(result.data);
}
