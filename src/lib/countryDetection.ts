import { COUNTRIES } from '../data/defaults';
import type { CountryCode } from '../types';

export type CountryDetectionSource = 'vercel' | 'timezone' | 'timezone-disambiguated' | 'unavailable';

export interface CountryDetection {
  country: CountryCode | null;
  source: CountryDetectionSource;
  timezoneCountry: CountryCode | null;
}

const countryCodes = new Set(Object.keys(COUNTRIES));

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === 'string' && countryCodes.has(value);
}

export function countryFromTimezone(timeZone: string): CountryCode | null {
  const normalized = timeZone.trim();
  if (['America/Caracas', 'America/Maracaibo'].includes(normalized)) return 'VE';
  if (['America/Bogota', 'America/Medellin', 'America/Cali', 'America/Barranquilla'].includes(normalized)) return 'CO';
  if (normalized === 'America/Lima') return 'PE';
  return null;
}

export async function detectCountry(timeZone: string): Promise<CountryDetection> {
  const localCountry = countryFromTimezone(timeZone);
  try {
    const response = await fetch('/api/country', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeZone }),
      credentials: 'same-origin',
    });
    if (response.ok) {
      const payload = await response.json() as { country?: unknown; source?: unknown; timezoneCountry?: unknown };
      return {
        country: isCountryCode(payload.country) ? payload.country : localCountry,
        source: payload.source === 'vercel' || payload.source === 'timezone' || payload.source === 'timezone-disambiguated'
          ? payload.source
          : localCountry ? 'timezone' : 'unavailable',
        timezoneCountry: isCountryCode(payload.timezoneCountry) ? payload.timezoneCountry : localCountry,
      };
    }
  } catch {
    // Local development and offline access still get a timezone-only suggestion.
  }
  return { country: localCountry, source: localCountry ? 'timezone' : 'unavailable', timezoneCountry: localCountry };
}
