import type { AppUser, CountryCode, FinanceData, Movement, PaymentMethod, Platform, UserSettings } from '../types';

export const COUNTRIES: Record<CountryCode, { label: string; flag: string; currency: Exclude<UserSettings['currency'], 'USD'>; currencyName: string; initialRate: number }> = {
  VE: { label: 'Venezuela', flag: '🇻🇪', currency: 'VES', currencyName: 'Bolívar', initialRate: 935.4819 },
  CO: { label: 'Colombia', flag: '🇨🇴', currency: 'COP', currencyName: 'Peso colombiano', initialRate: 3523.12 },
  PE: { label: 'Perú', flag: '🇵🇪', currency: 'PEN', currencyName: 'Sol', initialRate: 3.474 },
};

const platform = (id: string, name: string, color: string, badge: string, favorite = false, commission = 0): Platform => ({
  id, name, color, commission, cutoffDay: 0, badge, favorite,
});

export const PLATFORM_CATALOGS: Record<CountryCode, Platform[]> = {
  VE: [
    platform('yummy-rides', 'Yummy · Rides', '#e8a11a', 'Y', true),
    platform('yummy-delivery', 'Yummy · Delivery', '#ed7d24', 'Y', true),
    platform('ridery', 'Ridery', '#e55c68', 'R', true),
    platform('pedidosya', 'PedidosYa', '#e52f69', 'P'),
    platform('armi', 'Armi', '#7657cd', 'A'),
    platform('mototaxi-linea-local', 'Mototaxi / Línea Local', '#3f8294', 'M'),
    platform('particular', 'Particular / Mandaditos', '#249879', '✳', true),
  ],
  CO: [
    platform('rappi', 'Rappi', '#ec642e', 'R', true),
    platform('didi-moto', 'DiDi · Moto', '#d99008', 'D', true),
    platform('didi-food', 'DiDi · Food', '#edaa16', 'D'),
    platform('uber-moto', 'Uber · Moto', '#252936', 'U', true),
    platform('uber-eats', 'Uber · Eats', '#2a8b5e', 'U'),
    platform('indrive', 'inDrive', '#478d52', 'i'),
    platform('picap', 'Picap', '#7549bf', 'P'),
    platform('mensajeros-urbanos', 'Mensajeros Urbanos', '#21848a', 'M'),
    platform('particular', 'Particular', '#249879', '✳'),
  ],
  PE: [
    platform('pedidosya', 'PedidosYa', '#e52f69', 'P', true),
    platform('rappi', 'Rappi', '#ec642e', 'R', true),
    platform('indrive', 'inDrive', '#478d52', 'i', true),
    platform('uber-moto', 'Uber · Moto', '#252936', 'U'),
    platform('didi', 'DiDi', '#d99008', 'D'),
    platform('moti', 'Moti', '#6f59be', 'M'),
    platform('cabify', 'Cabify', '#7553d7', 'C'),
    platform('mototaxi', 'Mototaxi', '#3f8294', 'M'),
    platform('particular', 'Particular', '#249879', '✳'),
  ],
};

const catalogPlatformIds = new Set(Object.values(PLATFORM_CATALOGS).flatMap((items) => items.map((item) => item.id)));
const catalogPlatformNames = new Map<string, Set<string>>();
Object.values(PLATFORM_CATALOGS).flat().forEach((item) => {
  const names = catalogPlatformNames.get(item.id) || new Set<string>();
  names.add(item.name);
  catalogPlatformNames.set(item.id, names);
});
const retiredGenericPlatformIds = new Set(['viajes', 'delivery']);
const legacyDefaultIds = new Set(['viajes', 'delivery', 'particular']);

function isLegacyStarterSet(platforms: Platform[]) {
  return platforms.length === 3 && platforms.every((item) => legacyDefaultIds.has(item.id));
}

export function isCatalogPlatform(platformId: string) {
  return catalogPlatformIds.has(platformId) || retiredGenericPlatformIds.has(platformId) || platformId === 'particular';
}

/** Build the selected country's catalog while retaining saved edits and custom channels. */
export function platformsForCountry(country: CountryCode, existing?: Platform[]): Platform[] {
  const defaults = PLATFORM_CATALOGS[country];
  if (!existing?.length || isLegacyStarterSet(existing)) return defaults.map((item) => ({ ...item }));

  const previousById = new Map(existing.map((item) => [item.id, item]));
  const catalog = defaults.map((item) => {
    const previous = previousById.get(item.id);
    if (!previous) return { ...item };
    return {
      ...item,
      ...previous,
      favorite: previous.favorite ?? item.favorite,
      // Refresh default labels across countries but keep names the user customized.
      name: previous.name && catalogPlatformNames.get(item.id)?.has(previous.name) ? item.name : previous.name || item.name,
      id: item.id,
    };
  });
  const custom = existing.filter((item) => !isCatalogPlatform(item.id));
  return [...catalog, ...custom].slice(0, 50);
}

export const DEFAULT_PLATFORMS: UserSettings['platforms'] = platformsForCountry('VE');

export const DEFAULT_SETTINGS: UserSettings = {
  country: 'VE',
  currency: 'USD',
  exchangeRate: 1,
  exchangeRateManual: false,
  dailyGoal: 180,
  weeklyGoal: 1_260,
  weekCycleDays: 7,
  weekStartsOn: 1,
  vehicleType: 'Moto',
  wearCostPerKm: 0,
  platforms: DEFAULT_PLATFORMS,
  avatar: undefined,
  reminder: '',
  reminderDate: '',
  soundOnRegister: false,
  confirmationSound: 'default',
  dailyPhrasesEnabled: false,
  maintenanceReserveMode: 'off',
  maintenanceReservePercent: 0,
  maintenanceReserveDailyAmount: 0,
};

export const plans = [
  { id: 'start', name: 'Inicio', duration: '30 días', price: 2, description: 'Para probar el control de tus jornadas.', featured: false, unit: 'por mes' },
  { id: 'route', name: 'En ruta', duration: '90 días', price: 5, description: 'Tres meses para poner tus números al día.', featured: true, unit: 'cada 3 meses' },
  { id: 'year', name: 'A tu ritmo', duration: '365 días', price: 15, description: 'Un año completo de claridad financiera.', featured: false, unit: 'por año' },
] as const;

export const FREE_TRIAL_DAYS = 30;
export const REFERRAL_BONUS_DAYS = 7;

export function emptyFinanceData(country: CountryCode = 'VE', withSamples = false): FinanceData {
  const settings = {
    ...DEFAULT_SETTINGS,
    country,
    currency: 'USD' as const,
    exchangeRate: 1,
    platforms: platformsForCountry(country),
  };
  return {
    settings,
    theme: 'light',
    skin: 'default',
    movements: withSamples ? makeSampleMovements(country) : [],
    pendingSyncIds: [],
    pendingDeleteIds: [],
  };
}

function isoAtToday(hoursAgo: number, minutes = 0) {
  const date = new Date();
  date.setHours(date.getHours() - hoursAgo);
  date.setMinutes(date.getMinutes() - minutes, 0, 0);
  return date.toISOString();
}

export function makeSampleMovements(country: CountryCode = 'VE'): Movement[] {
  // The starter workspace is denominated in USD, even when sample channels
  // come from a country-specific catalog.
  const currency = 'USD' as const;
  const exchangeRate = 1;
  const sampleRails: Record<CountryCode, { rides: string; delivery: string; primaryPayment: PaymentMethod; secondaryPayment: PaymentMethod }> = {
    VE: { rides: 'yummy-rides', delivery: 'yummy-delivery', primaryPayment: 'mobile_payment', secondaryPayment: 'zinli' },
    CO: { rides: 'didi-moto', delivery: 'rappi', primaryPayment: 'nequi', secondaryPayment: 'daviplata' },
    PE: { rides: 'indrive', delivery: 'pedidosya', primaryPayment: 'yape', secondaryPayment: 'plin' },
  };
  const rails = sampleRails[country];
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yday = (hours: number) => {
    const d = new Date(yesterday);
    d.setHours(hours, 0, 0, 0);
    return d.toISOString();
  };
  const movements: Movement[] = [
    { id: 'sample-1', type: 'income', amount: 42, tip: 5, platformId: rails.rides, paymentMethod: rails.primaryPayment, currency, exchangeRate, km: 8.4, note: 'Centro → El Bosque', createdAt: isoAtToday(0, 35), commissionRate: 12 },
    { id: 'sample-2', type: 'income', amount: 28, tip: 2, platformId: 'particular', paymentMethod: 'cash', currency, exchangeRate, km: 5.1, note: 'Servicio particular', createdAt: isoAtToday(1, 20), commissionRate: 0 },
    { id: 'sample-3', type: 'expense', amount: 18, tip: 0, platformId: 'particular', paymentMethod: 'cash', currency, exchangeRate, category: 'Combustible', note: 'Recarga de combustible', createdAt: isoAtToday(2, 55), commissionRate: 0 },
    { id: 'sample-4', type: 'income', amount: 36, tip: 4, platformId: rails.delivery, paymentMethod: rails.secondaryPayment, currency, exchangeRate, km: 6.2, note: 'Entrega de almuerzo', createdAt: isoAtToday(4, 10), commissionRate: 10 },
    { id: 'sample-5', type: 'income', amount: 54, tip: 7, platformId: rails.rides, paymentMethod: 'transfer', currency, exchangeRate, km: 11.3, note: 'Viaje a Las Palmas', createdAt: yday(18), commissionRate: 12 },
    { id: 'sample-6', type: 'expense', amount: 9, tip: 0, platformId: 'particular', paymentMethod: 'cash', currency, exchangeRate, category: 'Peaje', note: 'Peaje ida y vuelta', createdAt: yday(15), commissionRate: 0 },
    { id: 'sample-7', type: 'income', amount: 31, tip: 3, platformId: rails.delivery, paymentMethod: country === 'VE' ? 'zelle' : rails.secondaryPayment, currency, exchangeRate, km: 4.5, note: 'Entrega express', createdAt: yday(12), commissionRate: 10 },
    { id: 'sample-8', type: 'income', amount: 48, tip: 4, platformId: 'particular', paymentMethod: 'cash', currency, exchangeRate, km: 9.6, note: 'Traslado programado', createdAt: yday(9), commissionRate: 0 },
  ];
  return movements;
}

export function userCountryDefaults(user: AppUser): UserSettings {
  const country = user.country || 'VE';
  return {
    ...DEFAULT_SETTINGS,
    country,
    currency: user.currency || 'USD',
    exchangeRate: user.currency && user.currency !== 'USD' ? COUNTRIES[country].initialRate : 1,
    platforms: platformsForCountry(country),
  };
}
