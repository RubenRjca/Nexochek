import type { Movement, UserSettings } from '../types';
import { dayLabel, getPeriodRange, localDateKey, movementInRange, startOfDay, sumMovements } from './format';

export interface NetPerHourBucket {
  key: string;
  label: string;
  net: number;
  hours: number;
  activeDays: number;
  netPerHour: number;
}

export interface WorkRhythmInsights {
  weekdays: NetPerHourBucket[];
  timeSlots: NetPerHourBucket[];
}

const TIME_SLOTS = [
  { key: 'overnight', label: 'Madrugada', start: 0, end: 6 },
  { key: 'morning', label: 'Mañana', start: 6, end: 12 },
  { key: 'afternoon', label: 'Tarde', start: 12, end: 18 },
  { key: 'evening', label: 'Noche', start: 18, end: 24 },
] as const;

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

function estimatedHours(movements: Movement[], maximumHours: number) {
  const timestamps = movements.map((movement) => new Date(movement.createdAt).getTime()).filter(Number.isFinite);
  if (!timestamps.length) return 0;
  const span = timestamps.length > 1 ? (Math.max(...timestamps) - Math.min(...timestamps)) / 3_600_000 : 1;
  return Math.min(maximumHours, Math.max(1, span));
}

function emptyBucket(key: string, label: string): NetPerHourBucket {
  return { key, label, net: 0, hours: 0, activeDays: 0, netPerHour: 0 };
}

/** Compares local weekdays and four local-time windows using the user's logged movements.
 * Work hours are estimated from the elapsed time between the first and last record in each shift.
 */
export function getWorkRhythmInsights(movements: Movement[], settings: UserSettings, from = new Date(), lookbackDays = 90): WorkRhythmInsights {
  const rangeStart = startOfDay(from);
  rangeStart.setDate(rangeStart.getDate() - Math.max(1, lookbackDays - 1));
  const validRows = movements.filter((movement) => {
    const timestamp = new Date(movement.createdAt).getTime();
    return Number.isFinite(timestamp) && timestamp >= rangeStart.getTime() && timestamp <= from.getTime();
  });
  const byDate = new Map<string, Movement[]>();
  validRows.forEach((movement) => {
    const key = localDateKey(movement.createdAt);
    const existing = byDate.get(key);
    if (existing) existing.push(movement);
    else byDate.set(key, [movement]);
  });

  const weekdayBuckets = Array.from({ length: 7 }, (_, day) => {
    const label = new Intl.DateTimeFormat('es', { weekday: 'long' }).format(new Date(2024, 0, 7 + day));
    return emptyBucket(String(day), label);
  });
  const slotBuckets = TIME_SLOTS.map((slot) => emptyBucket(slot.key, slot.label));

  byDate.forEach((dayRows, dateKey) => {
    const date = new Date(`${dateKey}T12:00:00`);
    const weekday = weekdayBuckets[date.getDay()];
    const daySummary = sumMovements(dayRows, settings);
    const dayHours = estimatedHours(dayRows, 18);
    weekday.net += daySummary.net;
    weekday.hours += dayHours;
    weekday.activeDays += 1;

    const rowsBySlot = TIME_SLOTS.map((slot) => ({
      slot,
      rows: dayRows.filter((movement) => {
        const hour = new Date(movement.createdAt).getHours();
        return hour >= slot.start && hour < slot.end;
      }),
    }));
    const slotHours = rowsBySlot.map(({ rows }) => estimatedHours(rows, 6));
    const allSlotHours = slotHours.reduce((sum, hours) => sum + hours, 0);
    rowsBySlot.forEach(({ slot, rows }, index) => {
      if (!rows.length) return;
      const bucket = slotBuckets.find((item) => item.key === slot.key);
      if (!bucket) return;
      const slotSummary = sumMovements(rows, settings);
      const slotNet = settings.maintenanceReserveMode === 'fixed' && allSlotHours > 0
        ? slotSummary.net + slotSummary.maintenanceReserve - daySummary.maintenanceReserve * slotHours[index] / allSlotHours
        : slotSummary.net;
      bucket.net += slotNet;
      bucket.hours += slotHours[index];
      bucket.activeDays += 1;
    });
  });

  [...weekdayBuckets, ...slotBuckets].forEach((bucket) => {
    bucket.netPerHour = bucket.hours > 0 ? bucket.net / bucket.hours : 0;
  });
  return { weekdays: weekdayBuckets, timeSlots: slotBuckets };
}

export function getPreviousPeriodNet(movements: Movement[], settings: UserSettings, period: 'daily' | 'weekly', from = new Date()) {
  const { start } = getPeriodRange(period, settings.weekStartsOn, from);
  const previousEnd = new Date(start);
  const previousStart = new Date(start);
  if (period === 'daily') previousStart.setDate(start.getDate() - 1);
  else previousStart.setDate(start.getDate() - 7);
  return sumMovements(movements.filter((movement) => movementInRange(movement, previousStart, previousEnd)), settings).net;
}
