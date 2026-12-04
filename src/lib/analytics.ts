import type { Movement, UserSettings } from '../types';
import { dayLabel, getPeriodRange, localDateKey, movementInRange, sumMovements } from './format';

export function getPeriodMovements(movements: Movement[], period: 'daily' | 'weekly', weekStartsOn: 0 | 1, from = new Date()) {
  const { start, end } = getPeriodRange(period, weekStartsOn, from);
  return movements.filter((movement) => movementInRange(movement, start, end));
}

export function getWeekBuckets(movements: Movement[], settings: UserSettings, from = new Date()) {
  const { start } = getPeriodRange('weekly', settings.weekStartsOn, from);
  const selectedDateKey = localDateKey(from);
  const isCurrentDate = selectedDateKey === localDateKey(new Date());
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const next = new Date(date);
    next.setDate(date.getDate() + 1);
    const rows = movements.filter((movement) => movementInRange(movement, date, next));
    const summary = sumMovements(rows, settings);
    const dateKey = localDateKey(date);
    return { date, label: dayLabel(`${dateKey}T12:00:00`), ...summary, active: isCurrentDate && dateKey === selectedDateKey, records: rows.length };
  });
}

export function getPreviousPeriodNet(movements: Movement[], settings: UserSettings, period: 'daily' | 'weekly', from = new Date()) {
  const { start } = getPeriodRange(period, settings.weekStartsOn, from);
  const previousEnd = new Date(start);
  const previousStart = new Date(start);
  if (period === 'daily') previousStart.setDate(start.getDate() - 1);
  else previousStart.setDate(start.getDate() - 7);
  return sumMovements(movements.filter((movement) => movementInRange(movement, previousStart, previousEnd)), settings).net;
}
