import { COUNTRIES } from '../data/defaults';
import type { CurrencyCode, GoalPeriod, Movement, UserSettings } from '../types';

const localeByCurrency: Record<CurrencyCode, string> = {
  VES: 'es-VE',
  COP: 'es-CO',
  PEN: 'es-PE',
  USD: 'es-US',
};

export function formatMoney(value: number, currency: CurrencyCode, options?: { compact?: boolean; decimals?: number }) {
  const decimals = options?.decimals ?? (currency === 'COP' ? 0 : 2);
  try {
    return new Intl.NumberFormat(localeByCurrency[currency], {
      style: 'currency',
      currency,
      maximumFractionDigits: options?.compact ? 0 : decimals,
      minimumFractionDigits: options?.compact ? 0 : Math.min(decimals, 2),
      notation: options?.compact ? 'compact' : 'standard',
    }).format(value);
  } catch {
    return `${currency} ${new Intl.NumberFormat('es').format(value)}`;
  }
}

export function formatUsd(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
}

export function getReferenceRate(currency: CurrencyCode) {
  if (currency === 'USD') return 1;
  return Object.values(COUNTRIES).find((country) => country.currency === currency)?.initialRate || 1;
}

export function convertCurrencyAmount(
  amount: number,
  sourceCurrency: CurrencyCode,
  sourceExchangeRate: number | undefined,
  targetCurrency: CurrencyCode,
  targetExchangeRate: number | undefined,
) {
  if (!Number.isFinite(amount) || sourceCurrency === targetCurrency) return Number.isFinite(amount) ? amount : 0;
  const sourceRate = Number.isFinite(sourceExchangeRate) && Number(sourceExchangeRate) > 0
    ? Number(sourceExchangeRate)
    : getReferenceRate(sourceCurrency);
  const targetRate = Number.isFinite(targetExchangeRate) && Number(targetExchangeRate) > 0
    ? Number(targetExchangeRate)
    : getReferenceRate(targetCurrency);
  const amountInUsd = sourceCurrency === 'USD' ? amount : amount / sourceRate;
  return targetCurrency === 'USD' ? amountInUsd : amountInUsd * targetRate;
}

export function movementAmountInSettings(movement: Movement, amount: number, settings: UserSettings) {
  const sourceCurrency = movement.currency || settings.currency;
  return convertCurrencyAmount(amount, sourceCurrency, movement.exchangeRate, settings.currency, settings.exchangeRate);
}

export function formatShortDate(date: Date, weekday = false) {
  return new Intl.DateTimeFormat('es', { ...(weekday ? { weekday: 'short' } : {}), day: 'numeric', month: 'short' }).format(date);
}

export function formatTime(date: Date | string) {
  return new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit' }).format(new Date(date));
}

export function formatLongDate(date: Date) {
  return new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

export function startOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

export function startOfWeek(date: Date, weekStartsOn: 0 | 1 = 1) {
  const start = startOfDay(date);
  const delta = (start.getDay() - weekStartsOn + 7) % 7;
  start.setDate(start.getDate() - delta);
  return start;
}

export function isSameDay(a: Date | string, b: Date) {
  const d = new Date(a);
  return d.getFullYear() === b.getFullYear() && d.getMonth() === b.getMonth() && d.getDate() === b.getDate();
}

export function sumMovements(movements: Movement[], settings: UserSettings) {
  const incomes = movements.filter((item) => item.type === 'income');
  const expenses = movements.filter((item) => item.type === 'expense');
  const gross = incomes.reduce((sum, item) => sum + movementAmountInSettings(item, item.amount, settings), 0);
  const tips = incomes.reduce((sum, item) => sum + movementAmountInSettings(item, item.tip, settings), 0);
  const expenseTotal = expenses.reduce((sum, item) => sum + movementAmountInSettings(item, item.amount, settings), 0);
  const commissions = incomes.reduce((sum, item) => sum + movementAmountInSettings(item, item.amount * (item.commissionRate ?? settings.platforms.find((platform) => platform.id === item.platformId)?.commission ?? 0) / 100, settings), 0);
  const cashIncome = incomes.filter((item) => item.paymentMethod === 'cash').reduce((sum, item) => sum + movementAmountInSettings(item, item.amount + item.tip, settings), 0);
  const digitalIncome = incomes.filter((item) => item.paymentMethod !== 'cash').reduce((sum, item) => sum + movementAmountInSettings(item, item.amount + item.tip, settings), 0);
  const km = movements.reduce((sum, item) => sum + (item.type === 'income' ? item.km || 0 : 0), 0);
  const wear = km * settings.wearCostPerKm;
  const netBeforeMaintenance = gross + tips - expenseTotal - commissions - wear;
  const workdayIncome = new Map<string, number>();
  incomes.forEach((movement) => {
    const key = localDateKey(movement.createdAt);
    workdayIncome.set(key, (workdayIncome.get(key) || 0) + movementAmountInSettings(movement, movement.amount + movement.tip, settings));
  });
  const maintenanceReserve = settings.maintenanceReserveMode === 'percentage'
    ? Array.from(workdayIncome.values()).reduce((sum, income) => sum + income * Math.min(100, Math.max(0, settings.maintenanceReservePercent)) / 100, 0)
    : settings.maintenanceReserveMode === 'fixed'
      ? workdayIncome.size * Math.max(0, settings.maintenanceReserveDailyAmount)
      : 0;
  return {
    gross,
    tips,
    expenses: expenseTotal,
    commissions,
    wear,
    maintenanceReserve,
    netBeforeMaintenance,
    cashIncome,
    digitalIncome,
    net: netBeforeMaintenance - maintenanceReserve,
    km,
    incomeCount: incomes.length,
  };
}

export function countWorkdays(movements: Movement[]) {
  return new Set(movements
    .filter((movement) => movement.type === 'income' && Number.isFinite(new Date(movement.createdAt).getTime()))
    .map((movement) => localDateKey(movement.createdAt))).size;
}

export function localDateKey(value: Date | string) {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function dayLabel(value: string) {
  return new Intl.DateTimeFormat('es', { weekday: 'short' }).format(new Date(value)).replace('.', '');
}

export function getPeriodRange(period: GoalPeriod, weekStartsOn: 0 | 1 = 1, from = new Date()) {
  const start = period === 'daily' ? startOfDay(from) : startOfWeek(from, weekStartsOn);
  const end = new Date(start);
  if (period === 'daily') end.setDate(end.getDate() + 1);
  else end.setDate(end.getDate() + 7);
  return { start, end };
}

export function movementInRange(movement: Movement, start: Date, end: Date) {
  const time = new Date(movement.createdAt).getTime();
  return time >= start.getTime() && time < end.getTime();
}
