import { useMemo } from 'react';
import { Activity, ArrowDownLeft, BadgePercent, Clock3, Footprints, Sparkles, TrendingUp } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useCurrentDate } from '../hooks/useCurrentDate';
import { getWeekBuckets } from '../lib/analytics';
import { formatMoney, formatShortDate, localDateKey, movementAmountInSettings, sumMovements } from '../lib/format';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export default function AnalyticsPage() {
  const { data } = useFinance();
  const rows = data.movements;
  const today = useCurrentDate();

  const summary = useMemo(() => sumMovements(rows, data.settings), [rows, data.settings]);
  const week = useMemo(() => getWeekBuckets(rows, data.settings, today), [rows, data.settings, today]);
  const now = Date.now();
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
  const incomeByDay = useMemo(() => {
    const days = new Map<string, typeof recentIncome>();
    recentIncome.forEach((movement) => {
      const key = localDateKey(movement.createdAt);
      const dayRows = days.get(key);
      if (dayRows) dayRows.push(movement);
      else days.set(key, [movement]);
    });
    return days;
  }, [recentIncome]);
  const totalLoggedHours = useMemo(() => Array.from(incomeByDay.values()).reduce((hours, dayRows) => {
    const times = dayRows.map((movement) => new Date(movement.createdAt).getTime());
    const span = times.length > 1 ? (Math.max(...times) - Math.min(...times)) / 3_600_000 : 1;
    return hours + Math.max(1, span);
  }, 0), [incomeByDay]);
  const revenuePerHour = useMemo(() => totalLoggedHours
    ? recentIncome.reduce((sum, movement) => sum + movementAmountInSettings(movement, movement.amount + movement.tip, data.settings), 0) / totalLoggedHours
    : 0, [recentIncome, totalLoggedHours, data.settings]);

  return <>
    <div className="page-heading"><div><div className="date-overline"><span className="date-pulse" />LECTURA DE TU ACTIVIDAD</div><h1>Lo que dicen <span>tus datos.</span></h1><p>Una mirada simple a cómo rinde tu esfuerzo.</p></div><div className="analytics-period-pill"><Activity size={15} /> Resumen de tu actividad</div></div>
    <section className="analytics-hero"><div className="analytics-hero-copy"><span className="card-eyebrow light-eyebrow"><Sparkles size={13} /> TU ACTIVIDAD, EN PERSPECTIVA</span><h2>El trabajo se nota.<br /><span>Los números también.</span></h2><p>Has registrado <strong>{rows.length} movimientos</strong> y recorrido <strong>{summary.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</strong>. Cada registro ayuda a contar tu historia con claridad.</p></div><div className="analytics-hero-metrics"><div><span>Ganancia libre registrada</span><strong>{formatMoney(summary.net, data.settings.currency)}</strong><small>todo el periodo · después de costos registrados</small></div><div className="analytics-hero-orb"><TrendingUp size={24} /></div><span className="analytics-hero-spark spark-a">✦</span><span className="analytics-hero-spark spark-b">✧</span></div></section>
    <div className="analytics-metric-grid">
      <article className="analytics-metric"><div className="analytics-metric-icon analytics-blue"><ArrowDownLeft size={17} /></div><span>Promedio por servicio</span><strong>{formatMoney(perTrip, data.settings.currency)}</strong><small>En los últimos 7 días</small></article>
      <article className="analytics-metric"><div className="analytics-metric-icon analytics-green"><Footprints size={17} /></div><span>Ingreso por km</span><strong>{formatMoney(summary.km ? (summary.gross + summary.tips) / summary.km : 0, data.settings.currency)}<small>/ km</small></strong><small>Ingresos + propina · todo el periodo</small></article>
      <article className="analytics-metric"><div className="analytics-metric-icon analytics-orange"><BadgePercent size={17} /></div><span>Comisiones anotadas</span><strong>{formatMoney(totalCommission, data.settings.currency)}</strong><small>Comisión registrada en cada movimiento</small></article>
      <article className="analytics-metric"><div className="analytics-metric-icon analytics-purple"><Clock3 size={17} /></div><span>Ingreso estimado por hora</span><strong>{formatMoney(revenuePerHour, data.settings.currency)}</strong><small>Últimos 7 días · según horarios registrados</small></article>
    </div>

    <div className="dashboard-grid analytics-grid">
      <section className="panel analytics-chart-panel"><div className="panel-heading"><div><span className="panel-kicker">TU RITMO</span><h2>Ganancia libre por día</h2></div><span className="chart-range-label">{formatShortDate(week[0]?.date || today)} — hoy</span></div><div className="analytics-chart" role="list" aria-label="Ganancia libre diaria esta semana">{week.map((day) => { const height = day.net === 0 ? 2 : Math.max(7, Math.abs(day.net) / maxNet * 100); return <div className={`analytics-chart-col${day.active ? ' active' : ''}${day.net < 0 ? ' is-negative' : ''}`} role="listitem" key={day.date.toDateString()} aria-label={`${day.label}: ${formatMoney(day.net, data.settings.currency)}, ${day.records} movimientos`}><span className="analytics-bar-tip">{day.net !== 0 ? formatMoney(day.net, data.settings.currency, { compact: true }) : ''}</span><div className="analytics-bar-track"><span style={{ height: `${height}%`, ...(day.net < 0 ? { background: '#d7726b' } : {}) }} /></div><span className="analytics-bar-label">{day.label}</span></div>; })}</div><div className="chart-axis"><span><span className="legend-dot legend-indigo" /> Neto estimado</span><span>Inicio de semana: {data.settings.weekStartsOn === 1 ? 'lunes' : 'domingo'}</span></div></section>
      <section className="panel best-day-panel"><div className="panel-heading"><div><span className="panel-kicker">TU MEJOR JORNADA · ESTA SEMANA</span><h2>Un buen día se reconoce</h2></div><div className="best-day-icon"><TrendingUp size={17} /></div></div>{bestDay ? <div className="best-day-content"><span className="best-day-date">{formatShortDate(bestDay.date, true)}</span><strong>{formatMoney(bestDay.net, data.settings.currency)}</strong><span className="best-day-caption">de ganancia libre · {bestDay.records} movimientos</span><div className="best-day-quote">“Cada jornada deja una pista de lo que funciona para ti.”</div></div> : <div className="compact-empty"><p>Todavía no hay jornadas para comparar. Empieza con un registro.</p></div>}</section>
    </div>

    <section className="panel platform-table-panel"><div className="panel-heading"><div><span className="panel-kicker">CANALES DE TRABAJO</span><h2>Cómo rinde cada uno</h2></div><span className="table-caption">Todo el periodo · gastos por canal incluidos</span></div>{platformStats.length ? <div className="responsive-table-wrap"><table className="platform-table"><thead><tr><th>Plataforma / canal</th><th>Servicios</th><th>Ingresos + propinas</th><th>Km registrados</th><th>Libre estimado</th></tr></thead><tbody>{platformStats.map((platform) => <tr key={platform.id}><td><span className="table-platform"><span className="platform-color-mark" style={{ backgroundColor: platform.color }}>{platform.badge}</span><strong>{platform.name}</strong></span></td><td>{platform.count}</td><td>{formatMoney(platform.gross, data.settings.currency)}</td><td>{platform.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</td><td className={platform.net < 0 ? 'table-negative' : 'table-positive'}>{formatMoney(platform.net, data.settings.currency)}</td></tr>)}</tbody></table></div> : <div className="empty-state"><div className="empty-icon"><Activity size={19} /></div><strong>Tu primera lectura empieza con un registro.</strong><p>Registra una jornada para comparar tus canales de trabajo.</p></div>}<div className="analytics-disclaimer"><span><Sparkles size={14} /> Libre por canal incluye gastos, comisiones y desgaste.</span><span>Estos datos no son asesoría financiera.</span></div></section>
  </>;
}
