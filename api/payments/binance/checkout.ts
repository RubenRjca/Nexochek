import { callPaymentServer, errorResponse, jsonBody, methodNotAllowed, noStore, requireAuth, stringValue, type ApiRequest, type ApiResponse } from '../../../api-lib/payments';

export default async function handler(request: ApiRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'POST') return methodNotAllowed(response, 'POST');
  const auth = await requireAuth(request, response);
  if (!auth) return;
  const body = jsonBody(request);
  const planId = stringValue(body?.planId, 80);
  if (!planId) return errorResponse(response, 400, 'Selecciona un pase disponible.');

  const result = await callPaymentServer(auth.token, { action: 'binance_checkout', planId });
  return response.status(result.status).json(result.data);
}
