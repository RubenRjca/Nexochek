import { fetchOfficialExchangeRateFromSources } from '../src/lib/exchangeRates';
import type { CountryCode } from '../src/types';

export interface RateApiRequest {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

export interface RateApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): RateApiResponse;
  json(payload: unknown): void;
  end(): void;
}

const timeZoneByCountry: Record<CountryCode, string> = {
  VE: 'America/Caracas',
  CO: 'America/Bogota',
  PE: 'America/Lima',
};

function isCountryCode(value: unknown): value is CountryCode {
  return value === 'VE' || value === 'CO' || value === 'PE';
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function countryDateKey(country: CountryCode) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timeZoneByCountry[country],
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function singleQuery(value: string | string[] | undefined) {
  return typeof value === 'string' ? value : undefined;
}

function noStore(response: RateApiResponse) {
  response.setHeader('Cache-Control', 'no-store, max-age=0');
}

export default async function handler(request: RateApiRequest, response: RateApiResponse) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    noStore(response);
    return response.status(405).json({ error: 'Método no permitido.' });
  }

  const countryValue = singleQuery(request.query?.country);
  const checkedOn = singleQuery(request.query?.date);
  if (!isCountryCode(countryValue) || !isDateKey(checkedOn) || checkedOn !== countryDateKey(countryValue)) {
    noStore(response);
    return response.status(400).json({ error: 'La consulta de tasa no es válida.' });
  }

  try {
    const snapshot = await fetchOfficialExchangeRateFromSources(countryValue, checkedOn, AbortSignal.timeout(8_000));
    response.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
    return response.status(200).json(snapshot);
  } catch {
    noStore(response);
    return response.status(502).json({ error: 'La fuente oficial de tasa no está disponible ahora.' });
  }
}
