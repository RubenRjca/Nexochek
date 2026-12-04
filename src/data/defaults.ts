import type { AppUser, CountryCode, FinanceData, Movement, UserSettings } from '../types';

export const COUNTRIES: Record<CountryCode, { label: string; flag: string; currency: 'VES' | 'COP' | 'PEN'; currencyName: string; initialRate: number }> = {
  VE: { label: 'Venezuela', flag: '🇻🇪', currency: 'VES', currencyName: 'Bolívar', initialRate: 44.5 },
  CO: { label: 'Colombia', flag: '🇨🇴', currency: 'COP', currencyName: 'Peso colombiano', initialRate: 4050 },
  PE: { label: 'Perú', flag: '🇵🇪', currency: 'PEN', currencyName: 'Sol', initialRate: 3.72 },
};

export const DEFAULT_PLATFORMS: UserSettings['platforms'] = [
  { id: 'viajes', name: 'Viajes', color: '#3978ff', commission: 12, cutoffDay: 0, badge: '↗' },
  { id: 'delivery', name: 'Delivery', color: '#f27b4c', commission: 10, cutoffDay: 0, badge: '✦' },
  { id: 'particular', name: 'Particular', color: '#34a788', commission: 0, cutoffDay: 0, badge: '✳' },
];

export const DEFAULT_SETTINGS: UserSettings = {
  country: 'VE',
  currency: 'VES',
  exchangeRate: COUNTRIES.VE.initialRate,
  dailyGoal: 180,
  weeklyGoal: 900,
  weekStartsOn: 1,
  vehicleType: 'Moto',
  wearCostPerKm: 0,
  platforms: DEFAULT_PLATFORMS,
  reminder: '',
  reminderDate: '',
};

export const plans = [
  { id: 'start', name: 'Inicio', duration: '30 días', price: 2, description: 'Para probar el control de tus jornadas.', featured: false, unit: 'por mes' },
  { id: 'route', name: 'En ruta', duration: '90 días', price: 5, description: 'Tres meses para poner tus números al día.', featured: true, unit: 'cada 3 meses' },
  { id: 'year', name: 'A tu ritmo', duration: '365 días', price: 15, description: 'Un año completo de claridad financiera.', featured: false, unit: 'por año' },
] as const;

export const FREE_TRIAL_DAYS = 14;
export const REFERRAL_BONUS_DAYS = 7;

export function emptyFinanceData(country: CountryCode = 'VE', withSamples = false): FinanceData {
  const settings = { ...DEFAULT_SETTINGS, country, currency: COUNTRIES[country].currency, exchangeRate: COUNTRIES[country].initialRate, platforms: DEFAULT_PLATFORMS.map((platform) => ({ ...platform })) };
  return {
    settings,
    theme: 'light',
    movements: withSamples ? makeSampleMovements() : [],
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

export function makeSampleMovements(): Movement[] {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yday = (hours: number) => {
    const d = new Date(yesterday);
    d.setHours(hours, 0, 0, 0);
    return d.toISOString();
  };
  return [
    { id: 'sample-1', type: 'income', amount: 42, tip: 5, platformId: 'viajes', paymentMethod: 'digital', km: 8.4, note: 'Centro → El Bosque', createdAt: isoAtToday(0, 35), commissionRate: 12 },
    { id: 'sample-2', type: 'income', amount: 28, tip: 2, platformId: 'particular', paymentMethod: 'cash', km: 5.1, note: 'Servicio particular', createdAt: isoAtToday(1, 20), commissionRate: 0 },
    { id: 'sample-3', type: 'expense', amount: 18, tip: 0, platformId: 'particular', paymentMethod: 'cash', category: 'Combustible', note: 'Recarga de combustible', createdAt: isoAtToday(2, 55), commissionRate: 0 },
    { id: 'sample-4', type: 'income', amount: 36, tip: 4, platformId: 'delivery', paymentMethod: 'digital', km: 6.2, note: 'Entrega de almuerzo', createdAt: isoAtToday(4, 10), commissionRate: 10 },
    { id: 'sample-5', type: 'income', amount: 54, tip: 7, platformId: 'viajes', paymentMethod: 'transfer', km: 11.3, note: 'Viaje a Las Palmas', createdAt: yday(18), commissionRate: 12 },
    { id: 'sample-6', type: 'expense', amount: 9, tip: 0, platformId: 'particular', paymentMethod: 'cash', category: 'Peaje', note: 'Peaje ida y vuelta', createdAt: yday(15), commissionRate: 0 },
    { id: 'sample-7', type: 'income', amount: 31, tip: 3, platformId: 'delivery', paymentMethod: 'digital', km: 4.5, note: 'Entrega express', createdAt: yday(12), commissionRate: 10 },
    { id: 'sample-8', type: 'income', amount: 48, tip: 4, platformId: 'particular', paymentMethod: 'cash', km: 9.6, note: 'Traslado programado', createdAt: yday(9), commissionRate: 0 },
  ];
}

export function userCountryDefaults(user: AppUser): UserSettings {
  const country = user.country || 'VE';
  return { ...DEFAULT_SETTINGS, country, currency: COUNTRIES[country].currency, exchangeRate: COUNTRIES[country].initialRate, platforms: DEFAULT_PLATFORMS.map((platform) => ({ ...platform })) };
}
