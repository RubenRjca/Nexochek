import { errorResponse, jsonBody, methodNotAllowed, noStore, requireAuth, stringValue, type ApiRequest, type ApiResponse } from '../../api-lib/payments';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  noStore(response);
  if (request.method !== 'POST') return methodNotAllowed(response, 'POST');
  const auth = await requireAuth(request, response);
  if (!auth) return;
  const body = jsonBody(request);
  if (!body || !isRecord(body.fxRates)) return errorResponse(response, 400, 'Configura las tasas para VE, CO y PE.');

  const fxRates: Record<string, number> = {};
  for (const country of ['VE', 'CO', 'PE']) {
    const rate = Number(body.fxRates[country]);
    if (!Number.isFinite(rate) || rate <= 0 || rate > 999999999999.9999) {
      return errorResponse(response, 400, `La tasa de ${country} debe ser mayor que cero.`);
    }
    fxRates[country] = rate;
  }

  try {
    const { data, error } = await auth.client.rpc('nexochek_update_payment_settings', {
      p_fx_rates: fxRates,
      p_airtm_username: stringValue(body.airtmUsername, 120) || null,
      p_airtm_link: stringValue(body.airtmLink, 500) || null,
      p_binance_usdt_address: stringValue(body.binanceUsdtAddress, 200) || null,
      p_binance_network: stringValue(body.binanceNetwork, 40) || null,
      p_binance_payment_link: stringValue(body.binancePaymentLink, 500) || null,
      p_ubii_enabled: body.ubiiEnabled === true,
      p_binance_enabled: body.binanceEnabled === true,
      p_airtm_enabled: body.airtmEnabled === true,
    });
    if (error) {
      console.error('Payment settings update failed', error.code || 'unknown');
      return errorResponse(response, error.code === '42501' ? 403 : 400, 'No se pudieron guardar los ajustes. Verifica tu rol de administración y los datos.');
    }
    return response.status(200).json({ saved: data === true });
  } catch {
    return errorResponse(response, 503, 'No se pudieron guardar los ajustes. Inténtalo de nuevo.');
  }
}
