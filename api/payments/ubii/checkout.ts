import { callPaymentServer, errorResponse, jsonBody, methodNotAllowed, noStore, requireAuth, stringValue, type ApiRequest, type ApiResponse } from '../../../api-lib/payments';

export default async function handler(request: ApiRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'POST') return methodNotAllowed(response, 'POST');
  const auth = await requireAuth(request, response);
  if (!auth) return;
  const body = jsonBody(request);
  const planId = stringValue(body?.planId, 80);
  const paymentMethod = stringValue(body?.paymentMethod, 30);
  if (!planId || (paymentMethod !== 'ubii_card' && paymentMethod !== 'ubii_c2p')) {
    return errorResponse(response, 400, 'Selecciona un plan y un método Ubii válido.');
  }

  const result = await callPaymentServer(auth.token, { action: 'ubii_checkout', planId, paymentMethod });
  return response.status(result.status).json(result.data);
}
