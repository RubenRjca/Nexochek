type CountryCode = 'VE' | 'CO' | 'PE';
type CountryRequest = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
};
type CountryResponse = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => CountryResponse;
  json: (payload: unknown) => void;
  end: () => void;
};

function isCountryCode(value: string): value is CountryCode {
  return value === 'VE' || value === 'CO' || value === 'PE';
}

function countryFromTimezone(value: unknown): CountryCode | null {
  if (typeof value !== 'string' || value.length > 100) return null;
  const timeZone = value.trim();
  if (timeZone === 'America/Caracas' || timeZone === 'America/Maracaibo') return 'VE';
  if (['America/Bogota', 'America/Medellin', 'America/Cali', 'America/Barranquilla'].includes(timeZone)) return 'CO';
  if (timeZone === 'America/Lima') return 'PE';
  return null;
}

export default function handler(request: CountryRequest, response: CountryResponse) {
  response.setHeader('Cache-Control', 'no-store, max-age=0');
  response.setHeader('Vary', 'x-vercel-ip-country');
  response.setHeader('X-Content-Type-Options', 'nosniff');

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    response.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {};
  const timeZone = typeof body.timeZone === 'string' ? body.timeZone : '';
  const timezoneCountry = countryFromTimezone(timeZone);
  const headerValue = request.headers['x-vercel-ip-country'];
  const edgeCountryCandidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const edgeCountry = typeof edgeCountryCandidate === 'string' && isCountryCode(edgeCountryCandidate.toUpperCase())
    ? edgeCountryCandidate.toUpperCase() as CountryCode
    : null;

  // Prefer the device timezone when a supported edge country conflicts with it;
  // this is a coarse VPN/disambiguation hint, never proof of physical location.
  const country = edgeCountry && timezoneCountry && edgeCountry !== timezoneCountry
    ? timezoneCountry
    : edgeCountry || timezoneCountry;
  const source = edgeCountry && timezoneCountry && edgeCountry !== timezoneCountry
    ? 'timezone-disambiguated'
    : edgeCountry ? 'vercel' : timezoneCountry ? 'timezone' : 'unavailable';

  response.status(200).json({ country, source, timezoneCountry });
}
