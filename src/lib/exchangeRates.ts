import type { CountryCode } from '../types';

export interface ExchangeRateSnapshot {
  rate: number;
  /** Effective date published by the source, in the source country's local calendar. */
  date: string;
  /** Date this device successfully checked the source. */
  checkedOn: string;
  source: string;
}

export type ExchangeRateCache = Partial<Record<CountryCode, ExchangeRateSnapshot>>;

const STORAGE_KEY = 'nexochek.exchange-rates.v1';
const TIME_ZONE_BY_COUNTRY: Record<CountryCode, string> = {
  VE: 'America/Caracas',
  CO: 'America/Bogota',
  PE: 'America/Lima',
};

function isCountryCode(value: unknown): value is CountryCode {
  return value === 'VE' || value === 'CO' || value === 'PE';
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function dateKeyFrom(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match && isDateKey(match[1]) ? match[1] : undefined;
}

function toPositiveRate(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  const raw = String(value).trim().replace(/\s+/g, '');
  const normalized = raw.includes(',') && raw.includes('.')
    ? raw.lastIndexOf(',') > raw.lastIndexOf('.')
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw.replace(/,/g, '')
    : raw.includes(',')
      ? /,\d{3}$/.test(raw) ? raw.replace(/,/g, '') : raw.replace(',', '.')
      : raw;
  const rate = Number(normalized);
  return Number.isFinite(rate) && rate > 0 && rate <= 1_000_000_000_000 ? rate : undefined;
}

export function countryDateKey(country: CountryCode, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: TIME_ZONE_BY_COUNTRY[country],
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function readExchangeRateCache(): ExchangeRateCache {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const cache: ExchangeRateCache = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!isCountryCode(key) || !value || typeof value !== 'object') continue;
      const item = value as Partial<ExchangeRateSnapshot>;
      const rate = toPositiveRate(item.rate);
      if (!rate || !isDateKey(item.date) || !isDateKey(item.checkedOn) || typeof item.source !== 'string') continue;
      cache[key] = { rate, date: item.date, checkedOn: item.checkedOn, source: item.source.slice(0, 100) };
    }
    return cache;
  } catch {
    return {};
  }
}

export function saveExchangeRateSnapshot(country: CountryCode, snapshot: ExchangeRateSnapshot) {
  const cache = readExchangeRateCache();
  const next = { ...cache, [country]: snapshot };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Keep the fresh rate in memory even if local device storage is unavailable.
  }
  return next;
}

async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    credentials: 'omit',
    signal,
  });
  if (!response.ok) throw new Error(`La fuente de tasa respondió ${response.status}.`);
  return response.json() as Promise<unknown>;
}

function makeSnapshot(rateValue: unknown, dateValue: unknown, checkedOn: string, source: string) {
  const rate = toPositiveRate(rateValue);
  const date = dateKeyFrom(dateValue);
  if (!rate || !date || date > checkedOn) return undefined;
  return { rate, date, checkedOn, source } satisfies ExchangeRateSnapshot;
}

async function fetchVenezuelanRate(checkedOn: string, signal: AbortSignal) {
  // The public JSON mirror is built from the BCV's published USD/VES rate and
  // exposes historical snapshots so a next-business-day quote is not applied early.
  const historyUrl = `https://bcv.today/api/v1/history/${checkedOn}.json`;
  try {
    const history = await fetchJson(historyUrl, signal) as Record<string, unknown>;
    const snapshot = makeSnapshot(history.USD, history.effective_date || history.date, checkedOn, 'BCV · USD/VES');
    if (snapshot) return snapshot;
  } catch {
    // Fall through to the latest source snapshot if the daily archive is unavailable.
  }

  const latest = await fetchJson('https://bcv.today/api/v1/rate.json', signal) as Record<string, unknown>;
  const snapshot = makeSnapshot(latest.USD, latest.effective_date || latest.date, checkedOn, 'BCV · USD/VES');
  if (!snapshot) throw new Error('La fuente BCV no publicó una tasa vigente válida.');
  return snapshot;
}

async function fetchColombianRate(checkedOn: string, signal: AbortSignal) {
  const url = new URL('https://www.datos.gov.co/resource/32sa-8pi3.json');
  url.searchParams.set('$select', 'valor,vigenciadesde,vigenciahasta');
  url.searchParams.set('$where', `vigenciadesde <= '${checkedOn}T23:59:59'`);
  url.searchParams.set('$order', 'vigenciadesde DESC');
  url.searchParams.set('$limit', '1');
  const rows = await fetchJson(url.toString(), signal);
  if (!Array.isArray(rows) || !rows.length || !rows[0] || typeof rows[0] !== 'object') {
    throw new Error('La fuente TRM no devolvió una tasa vigente.');
  }
  const row = rows[0] as Record<string, unknown>;
  const snapshot = makeSnapshot(row.valor, row.vigenciadesde, checkedOn, 'Superfinanciera · TRM');
  if (!snapshot) throw new Error('La fuente TRM no devolvió una tasa vigente válida.');
  return snapshot;
}

const spanishMonths: Record<string, number> = {
  ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5,
  jul: 6, ago: 7, sep: 8, oct: 9, nov: 10, dic: 11,
};

function parseBcrpPeriod(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const match = value.trim().match(/^(\d{1,2})[.\s-]+([A-Za-z]{3})[.\s-]+(\d{2,4})$/);
  if (!match) return undefined;
  const month = spanishMonths[match[2].toLowerCase()];
  if (month === undefined) return undefined;
  const yearValue = Number(match[3]);
  const year = match[3].length === 2 ? 2000 + yearValue : yearValue;
  const day = Number(match[1]);
  const date = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return undefined;
  return date.toISOString().slice(0, 10);
}

async function fetchPeruvianRate(checkedOn: string, signal: AbortSignal) {
  const fromDate = new Date(`${checkedOn}T12:00:00Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - 14);
  const from = fromDate.toISOString().slice(0, 10);
  const url = `https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04638PD/json/${from}/${checkedOn}/esp`;
  const payload = await fetchJson(url, signal) as { periods?: unknown };
  if (!Array.isArray(payload.periods)) throw new Error('La fuente BCRP no devolvió datos diarios.');

  const candidates = payload.periods.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return [];
    const period = entry as { name?: unknown; values?: unknown };
    const date = parseBcrpPeriod(period.name);
    const values = Array.isArray(period.values) ? period.values : [];
    const rate = toPositiveRate(values[0]);
    if (!date || date > checkedOn || !rate) return [];
    return [{ date, rate }];
  }).sort((a, b) => a.date.localeCompare(b.date));

  const latest = candidates[candidates.length - 1];
  if (!latest) throw new Error('La fuente BCRP aún no publicó una tasa válida para este periodo.');
  return {
    rate: latest.rate,
    date: latest.date,
    checkedOn,
    source: 'BCRP · interbancario venta',
  } satisfies ExchangeRateSnapshot;
}

export async function fetchOfficialExchangeRateFromSources(country: CountryCode, checkedOn: string, signal: AbortSignal) {
  if (!isCountryCode(country)) throw new Error('El país no tiene una fuente de tasa configurada.');
  if (!isDateKey(checkedOn)) throw new Error('La fecha de consulta no es válida.');
  if (country === 'VE') return fetchVenezuelanRate(checkedOn, signal);
  if (country === 'CO') return fetchColombianRate(checkedOn, signal);
  return fetchPeruvianRate(checkedOn, signal);
}

export async function fetchOfficialExchangeRate(country: CountryCode, checkedOn: string, signal: AbortSignal) {
  if (!isCountryCode(country)) throw new Error('El país no tiene una fuente de tasa configurada.');
  if (!isDateKey(checkedOn)) throw new Error('La fecha de consulta no es válida.');
  if (import.meta.env.DEV) return fetchOfficialExchangeRateFromSources(country, checkedOn, signal);
  const query = new URLSearchParams({ country, date: checkedOn });
  const payload = await fetchJson(`/api/exchange-rate?${query.toString()}`, signal);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('El servicio de tasa devolvió una respuesta no válida.');
  }
  const row = payload as Record<string, unknown>;
  if (row.checkedOn !== checkedOn || typeof row.source !== 'string') {
    throw new Error('El servicio de tasa devolvió una respuesta no válida.');
  }
  const snapshot = makeSnapshot(row.rate, row.date, checkedOn, row.source);
  if (!snapshot) throw new Error('El servicio de tasa devolvió una tasa oficial no válida.');
  return snapshot;
}
