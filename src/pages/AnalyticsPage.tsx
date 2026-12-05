import { useMemo } from 'react';
import { Activity, ArrowDownLeft, BadgePercent, CalendarDays, Clock3, Download, Footprints, Sparkles, Target, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useFinance } from '../context/FinanceContext';
import { useCurrentDate } from '../hooks/useCurrentDate';
import { getPeriodMovements, getWeekBuckets, getWorkRhythmInsights, type NetPerHourBucket } from '../lib/analytics';
import { downloadClosingCard } from '../lib/closingCard';
import { formatMoney, formatShortDate, localDateKey, movementAmountInSettings, sumMovements } from '../lib/format';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const ANALYTICS_LOOKBACK_DAYS = 90;

function RhythmRanking({ rows, currency }: { rows: NetPerHourBucket[]; currency: 'VES' | 'COP' | 'PEN' | 'USD' }) {
  if (!rows.length) return <div className="analytics-rhythm-empty">Aún no hay registros suficientes para comparar este grupo.</div>;
  const maximum = Math.max(1, ...rows.map((row) => Math.abs(row.netPerHour)));
  return <ol className="analytics-rhythm-list">{rows.map((row, index) => {
    const width = Math.min(100, Math.abs(row.netPerHour) / maximum * 100);
    return <li className={`analytics-rhythm-row${row.netPerHour < 0 ? ' is-negative' : ''}`} key={row.key}>
      <div className="analytics-rhythm-label"><span><i>{String(index + 1).padStart(2, '0')}</i><strong>{row.label}</strong></span><strong>{formatMoney(row.netPerHour, currency)}<small> / h</small></strong></div>
      <div className="analytics-rhythm-track" aria-hidden="true"><span style={{ width: `${width}%` }} /></div>
      <small className="analytics-rhythm-meta">{row.activeDays} {row.activeDays === 1 ? 'jornada' : 'jornadas'} · {row.hours.toLocaleString('es', { maximumFractionDigits: 1 })} h estimadas</small>
    </li>;
  })}</ol>;
}

export default function AnalyticsPage() {
  const { data } = useFinance();
  const rows = data.movements;
  const today = useCurrentDate();
  const todayKey = localDateKey(today);

  const summary = useMemo(() => sumMovements(rows, data.settings), [rows, data.settings]);
  const week = useMemo(() => getWeekBuckets(rows, data.settings, today), [rows, data.settings, today]);
  const currentWeekMovements = useMemo(() => getPeriodMovements(rows, 'weekly', data.settings.weekStartsOn, today)
    .filter((movement) => new Date(movement.createdAt).getTime() <= today.getTime()), [data.settings.weekStartsOn, rows, today]);
  const weeklySummary = useMemo(() => sumMovements(currentWeekMovements, data.settings), [currentWeekMovements, data.settings]);
  const dailyMovements = useMemo(() => rows.filter((movement) => localDateKey(movement.createdAt) === todayKey
    && new Date(movement.createdAt).getTime() <= today.getTime()), [rows, today, todayKey]);
  const dailySummary = useMemo(() => sumMovements(dailyMovements, data.settings), [dailyMovements, data.settings]);
  const weeklyGoal = Number.isFinite(data.settings.weeklyGoal) ? Math.max(0, data.settings.weeklyGoal) : 0;
  const hasWeeklyGoal = weeklyGoal > 0;
  const weeklyGoalProgress = hasWeeklyGoal ? Math.max(0, Math.min(100, weeklySummary.net / weeklyGoal * 100)) : 0;
  const remainingDays = Math.max(1, week.filter((day) => localDateKey(day.date) >= todayKey).length);
  const amountRemaining = hasWeeklyGoal ? Math.max(0, weeklyGoal - weeklySummary.net) : 0;
  const averagePerRemainingDay = amountRemaining / remainingDays;
  const weeklyGoalReached = hasWeeklyGoal && weeklySummary.net >= weeklyGoal;

  const now = today.getTime();
  const recentWeek = useMemo(() => rows.filter((movement) => {
    const timestamp = new Date(movement.createdAt).getTime();
    return Number.isFinite(timestamp) && timestamp <= now && timestamp >= now - SEVEN_DAYS_MS;
  }), [rows, now]);
  const recentIncome = useMemo(() => recentWeek.filter((movement) => movement.type === 'income'), [recentWeek]);
  const perTrip = useMemo(() => recentIncome.length
    ? recentIncome.reduce((sum, movement) => sum + movementAmountInSettings(movement, movement.amount + movement.tip, data.settings), 0) / recentIncome.length
    : 0, [recentIncome, data.settings]);
  const activeDays = useMemo(() => week.filter((day) => day.records > 0), [week]);
  const bestDay = useMemo(() => activeDays.length ? activeDays.reduce((best, current) => current.net > best.net ? current : best) : null, [activeDays]);
  const totalCommission = useMemo(() => rows.filter((movement) => movement.type === 'income').reduce((sum, movement) => sum + movementAmountInSettings(
    movement,
    movement.amount * (movement.commissionRate ?? data.settings.platforms.find((platform) => platform.id === movement.platformId)?.commission ?? 0) / 100,
    data.settings,
  ), 0), [rows, data.settings]);
  const platformStats = useMemo(() => data.settings.platforms.map((platform) => {
    const platformMovements = rows.filter((movement) => movement.platformId === platform.id);
    const incomeRows = platformMovements.filter((movement) => movement.type === 'income');
    const gross = incomeRows.reduce((sum, movement) => sum + movementAmountInSettings(movement, movement.amount + movement.tip, data.settings), 0);
    const km = incomeRows.reduce((sum, movement) => sum + (movement.km || 0), 0);
    return {
      ...platform,
      count: incomeRows.length,
      gross,
      km,
      net: sumMovements(platformMovements, data.settings).net,
    };
  }).filter((platform) => platform.count).sort((a, b) => b.net - a.net), [data.settings, rows]);
  const maxNet = Math.max(1, ...week.map((day) => Math.abs(day.net)));
  const recentMovementsByDay = useMemo(() => {
    const days = new Map<string, typeof recentWeek>();
    recentWeek.forEach((movement) => {
      const key = localDateKey(movement.createdAt);
      const dayRows = days.get(key);
      if (dayRows) dayRows.push(movement);
      else days.set(key, [movement]);
    });
    return days;
  }, [recentWeek]);
  const totalEstimatedHours = useMemo(() => Array.from(recentMovementsByDay.values()).reduce((hours, dayRows) => {
    const times = dayRows.map((movement) => new Date(movement.createdAt).getTime());
    const span = times.length > 1 ? (Math.max(...times) - Math.min(...times)) / 3_600_000 : 1;
    return hours + Math.max(1, span);
  }, 0), [recentMovementsByDay]);
  const recentNet = useMemo(() => sumMovements(recentWeek, data.settings).net, [recentWeek, data.settings]);
  const netProfitPerHour = totalEstimatedHours ? recentNet / totalEstimatedHours : 0;
  const rhythm = useMemo(() => getWorkRhythmInsights(rows, data.settings, today, ANALYTICS_LOOKBACK_DAYS), [data.settings, rows, today]);
  const weekdayRanking = useMemo(() => rhythm.weekdays.filter((item) => item.activeDays > 0).sort((a, b) => b.netPerHour - a.netPerHour), [rhythm.weekdays]);
  const timeSlotRanking = useMemo(() => rhythm.timeSlots.filter((item) => item.activeDays > 0).sort((a, b) => b.netPerHour - a.netPerHour), [rhythm.timeSlots]);

  const downloadDailySummary = () => downloadClosingCard({
    period: 'daily',
    rangeLabel: formatShortDate(today, true),
    currency: data.settings.currency,
    gross: dailySummary.gross + dailySummary.tips,
    expenses: dailySummary.expenses,
    maintenanceReserve: dailySummary.maintenanceReserve,
    net: dailySummary.net,
    goal: Math.max(0, data.settings.dailyGoal),
  });
  const downloadWeeklySummary = () => downloadClosingCard({
    period: 'weekly',
    rangeLabel: `${formatShortDate(week[0]?.date || today)} — ${formatShortDate(week[6]?.date || today)}`,
    currency: data.settings.currency,
    gross: weeklySummary.gross + weeklySummary.tips,
    expenses: weeklySummary.expenses,
    maintenanceReserve: weeklySummary.maintenanceReserve,
    net: weeklySummary.net,
    goal: weeklyGoal,
  });

  return <>
    <div className="page-heading"><div><div className="date-overline"><span className="date-pulse" />LECTURA DE TU ACTIVIDAD</div><h1>Lo que dicen <span>tus datos.</span></h1><p>Una mirada simple a cómo rinde tu esfuerzo.</p></div><div className="analytics-period-pill"><Activity size={15} /> Resumen de tu actividad</div></div>
    <section className="analytics-hero"><div className="analytics-hero-copy"><span className="card-eyebrow light-eyebrow"><Sparkles size={13} /> TU ACTIVIDAD, EN PERSPECTIVA</span><h2>El trabajo se nota.<br /><span>Los números también.</span></h2><p>Has registrado <strong>{rows.length} movimientos</strong> y recorrido <strong>{summary.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</strong>. Cada registro ayuda a contar tu historia con claridad.</p></div><div className="analytics-hero-metrics"><div><span>Ganancia libre real registrada</span><strong>{formatMoney(summary.net, data.settings.currency)}</strong><small>todo el periodo · incluye gastos, costos y reserva</small></div><div className="analytics-hero-orb"><TrendingUp size={24} /></div><span className="analytics-hero-spark spark-a">✦</span><span className="analytics-hero-spark spark-b">✧</span></div></section>
    <div className="analytics-metric-grid">
      <article className="analytics-metric"><div className="analytics-metric-icon analytics-blue"><ArrowDownLeft size={17} /></div><span>Promedio por servicio</span><strong>{formatMoney(perTrip, data.settings.currency)}</strong><small>En los últimos 7 días</small></article>
      <article className="analytics-metric"><div className="analytics-metric-icon analytics-green"><Footprints size={17} /></div><span>Ingreso por km</span><strong>{formatMoney(summary.km ? (summary.gross + summary.tips) / summary.km : 0, data.settings.currency)}<small>/ km</small></strong><small>Ingresos + propina · todo el periodo</small></article>
      <article className="analytics-metric"><div className="analytics-metric-icon analytics-orange"><BadgePercent size={17} /></div><span>Comisiones anotadas</span><strong>{formatMoney(totalCommission, data.settings.currency)}</strong><small>Comisión registrada en cada movimiento</small></article>
      <article className="analytics-metric"><div className="analytics-metric-icon analytics-purple"><Clock3 size={17} /></div><span>Ganancia neta estimada por hora</span><strong>{formatMoney(netProfitPerHour, data.settings.currency)}</strong><small>Últimos 7 días · neto de gastos, comisiones, desgaste y reserva; horas estimadas</small></article>
    </div>

    <section className="panel analytics-week-goal" aria-label="Avance de la meta semanal">
      <div className="analytics-week-goal-copy"><span className="panel-kicker"><Target size={13} /> META SEMANAL · AVANCE ACTUAL</span><strong>{!hasWeeklyGoal ? 'Meta semanal sin configurar' : weeklyGoalReached ? '¡Meta semanal alcanzada!' : `Faltan ${formatMoney(amountRemaining, data.settings.currency)}`}</strong><span>{!hasWeeklyGoal ? 'Configura una meta en Ajustes para activar este cálculo.' : weeklyGoalReached ? 'Ya alcanzaste tu objetivo; el promedio necesario es cero.' : `Promedia ${formatMoney(averagePerRemainingDay, data.settings.currency)} por día durante los ${remainingDays} días restantes, contando hoy.`}</span></div>
      <div className="analytics-week-goal-meter"><div><strong>{formatMoney(weeklySummary.net, data.settings.currency)}</strong><span>{hasWeeklyGoal ? `de ${formatMoney(weeklyGoal, data.settings.currency)} · ${Math.round(weeklyGoalProgress)}%` : 'sin meta'}</span></div><div className="weekly-goal-track" role="progressbar" aria-label="Progreso hacia la meta semanal actual" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(weeklyGoalProgress)} aria-valuetext={hasWeeklyGoal ? `${Math.round(weeklyGoalProgress)}% de ${formatMoney(weeklyGoal, data.settings.currency)}` : 'Sin meta semanal configurada'}><span style={{ width: `${weeklyGoalProgress}%` }} /></div></div>
      <Link className="panel-action analytics-week-goal-link" to="/app/settings#goals">Ajustar meta <Target size={14} /></Link>
    </section>

    <section className="panel analytics-closing-panel"><div className="panel-heading"><div><span className="panel-kicker">COMPARTE TU PROGRESO</span><h2>Tarjeta visual de cierre</h2></div><span className="chart-range-label">Se crea y descarga en este dispositivo</span></div><p>Incluye bruto, gastos, reserva, ganancia libre real y cumplimiento de meta.</p><div className="analytics-export-actions"><button className="button button-outline" type="button" onClick={() => { void downloadDailySummary(); }}><Download size={16} /> Descargar cierre diario</button><button className="button button-primary" type="button" onClick={() => { void downloadWeeklySummary(); }}><Download size={16} /> Descargar cierre semanal</button></div></section>

    <section className="panel analytics-rhythm-panel"><div className="panel-heading"><div><span className="panel-kicker">DÍAS Y HORAS CON MEJOR RENDIMIENTO</span><h2>Tu ritmo por hora</h2></div><span className="chart-range-label">Últimos {ANALYTICS_LOOKBACK_DAYS} días · por movimientos</span></div><p className="analytics-rhythm-note">La ganancia neta por hora se estima con el tiempo entre tus registros; gastos, comisiones, desgaste y reserva se descuentan.</p><div className="analytics-rhythm-grid"><div className="analytics-rhythm-group"><h3><CalendarDays size={15} /> Días de la semana</h3><RhythmRanking rows={weekdayRanking} currency={data.settings.currency} /></div><div className="analytics-rhythm-group"><h3><Clock3 size={15} /> Franjas horarias</h3><RhythmRanking rows={timeSlotRanking} currency={data.settings.currency} /></div></div></section>

    <div className="dashboard-grid analytics-grid">
      <section className="panel analytics-chart-panel"><div className="panel-heading"><div><span className="panel-kicker">TU RITMO</span><h2>Ganancia libre por día</h2></div><span className="chart-range-label">{formatShortDate(week[0]?.date || today)} — hoy</span></div><div className="analytics-chart" role="list" aria-label="Ganancia libre diaria esta semana">{week.map((day) => { const height = day.net === 0 ? 2 : Math.max(7, Math.abs(day.net) / maxNet * 100); return <div className={`analytics-chart-col${day.active ? ' active' : ''}${day.net < 0 ? ' is-negative' : ''}`} role="listitem" key={day.date.toDateString()} aria-label={`${day.label}: ${formatMoney(day.net, data.settings.currency)}, ${day.records} movimientos`}><span className="analytics-bar-tip">{day.net !== 0 ? formatMoney(day.net, data.settings.currency, { compact: true }) : ''}</span><div className="analytics-bar-track"><span style={{ height: `${height}%`, ...(day.net < 0 ? { background: '#d7726b' } : {}) }} /></div><span className="analytics-bar-label">{day.label}</span></div>; })}</div><div className="chart-axis"><span><span className="legend-dot legend-indigo" /> Neto estimado</span><span>Inicio de semana: {data.settings.weekStartsOn === 1 ? 'lunes' : 'domingo'}</span></div></section>
      <section className="panel best-day-panel"><div className="panel-heading"><div><span className="panel-kicker">TU MEJOR JORNADA · ESTA SEMANA</span><h2>Un buen día se reconoce</h2></div><div className="best-day-icon"><TrendingUp size={17} /></div></div>{bestDay ? <div className="best-day-content"><span className="best-day-date">{formatShortDate(bestDay.date, true)}</span><strong>{formatMoney(bestDay.net, data.settings.currency)}</strong><span className="best-day-caption">de ganancia libre real · {bestDay.records} movimientos</span><div className="best-day-quote">“Cada jornada deja una pista de lo que funciona para ti.”</div></div> : <div className="compact-empty"><p>Todavía no hay jornadas para comparar. Empieza con un registro.</p></div>}</section>
    </div>

    <section className="panel platform-table-panel"><div className="panel-heading"><div><span className="panel-kicker">CANALES DE TRABAJO</span><h2>Cómo rinde cada uno</h2></div><span className="table-caption">Todo el periodo · gastos por canal incluidos</span></div>{platformStats.length ? <div className="responsive-table-wrap"><table className="platform-table"><thead><tr><th>Plataforma / canal</th><th>Servicios</th><th>Ingresos + propinas</th><th>Km registrados</th><th>Libre estimado</th></tr></thead><tbody>{platformStats.map((platform) => <tr key={platform.id}><td><span className="table-platform"><span className="platform-color-mark" style={{ backgroundColor: platform.color }}>{platform.badge}</span><strong>{platform.name}</strong></span></td><td>{platform.count}</td><td>{formatMoney(platform.gross, data.settings.currency)}</td><td>{platform.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</td><td className={platform.net < 0 ? 'table-negative' : 'table-positive'}>{formatMoney(platform.net, data.settings.currency)}</td></tr>)}</tbody></table></div> : <div className="empty-state"><div className="empty-icon"><Activity size={19} /></div><strong>Tu primera lectura empieza con un registro.</strong><p>Registra una jornada para comparar tus canales de trabajo.</p></div>}<div className="analytics-disclaimer"><span><Sparkles size={14} /> Libre por canal incluye gastos, comisiones, desgaste y reserva.</span><span>Estos datos no son asesoría financiera.</span></div></section>
  </>;
}
