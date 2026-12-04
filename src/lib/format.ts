import type { CurrencyCode, GoalPeriod, Movement, UserSettings } from '../types';

const localeByCurrency: Record<CurrencyCode, string> = {
  VES: 'es-VE',
  COP: 'es-CO',
  PEN: 'es-PE',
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
  const gross = incomes.reduce((sum, item) => sum + item.amount, 0);
  const tips = incomes.reduce((sum, item) => sum + item.tip, 0);
  const expenseTotal = expenses.reduce((sum, item) => sum + item.amount, 0);
  const commissions = incomes.reduce((sum, item) => sum + item.amount * (item.commissionRate ?? settings.platforms.find((platform) => platform.id === item.platformId)?.commission ?? 0) / 100, 0);
  const km = movements.reduce((sum, item) => sum + (item.type === 'income' ? item.km || 0 : 0), 0);
  const wear = km * settings.wearCostPerKm;
  return { gross, tips, expenses: expenseTotal, commissions, wear, net: gross + tips - expenseTotal - commissions - wear, km, incomeCount: incomes.length };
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
