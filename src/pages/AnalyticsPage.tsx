import { useMemo } from 'react';
import { Activity, ArrowDownLeft, BadgePercent, Clock3, Footprints, Sparkles, TrendingUp } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { getWeekBuckets } from '../lib/analytics';
import { formatMoney, formatShortDate, localDateKey, movementAmountInSettings, sumMovements } from '../lib/format';

export default function AnalyticsPage() {
  const { data } = useFinance();
  const rows = data.movements;
  const summary = sumMovements(rows, data.settings);
  const week = getWeekBuckets(rows, data.settings);
  const recentWeek = rows.filter((movement) => Date.now() - new Date(movement.createdAt).getTime() <= 7 * 24 * 60 * 60 * 1000);
  const trips = recentWeek.filter((movement) => movement.type === 'income');
  const perTrip = trips.length ? trips.reduce((sum, movement) => sum + movementAmountInSettings(movement, movement.amount + movement.tip, data.settings), 0) / trips.length : 0;
  const activeDays = week.filter((day) => day.records > 0);
  const bestDay = activeDays.length ? activeDays.reduce((best, current) => current.net > best.net ? current : best) : null;
  const totalCommission = rows.filter((movement) => movement.type === 'income').reduce((sum, movement) => sum + movementAmountInSettings(movement, movement.amount * (movement.commissionRate ?? data.settings.platforms.find((platform) => platform.id === movement.platformId)?.commission ?? 0) / 100, data.settings), 0);
  const platformStats = useMemo(() => data.settings.platforms.map((platform) => {
    const activity = rows.filter((movement) => movement.type === 'income' && movement.platformId === platform.id);
    const gross = activity.reduce((sum, movement) => sum + movementAmountInSettings(movement, movement.amount + movement.tip, data.settings), 0);
    const km = activity.reduce((sum, movement) => sum + (movement.km || 0), 0);
    const net = activity.reduce((sum, movement) => sum + movementAmountInSettings(movement, movement.amount + movement.tip - movement.amount * (movement.commissionRate ?? platform.commission) / 100, data.settings), 0);
    return { ...platform, count: activity.length, gross, km, net, kmRate: km ? gross / km : 0 };
  }).filter((platform) => platform.count).sort((a, b) => b.net - a.net), [data.settings, rows]);
  const maxNet = Math.max(1, ...week.map((day) => Math.max(0, day.net)));
  const incomeByDay = new Map<string, typeof recentWeek>();
  recentWeek.filter((movement) => movement.type === 'income').forEach((movement) => {
    const key = localDateKey(movement.createdAt);
    incomeByDay.set(key, [...(incomeByDay.get(key) || []), movement]);
  });
  const totalLoggedHours = Array.from(incomeByDay.values()).reduce((hours, dayRows) => {
    const times = dayRows.map((movement) => new Date(movement.createdAt).getTime());
    const span = times.length > 1 ? (Math.max(...times) - Math.min(...times)) / 3_600_000 : 1;
    return hours + Math.max(1, span);
  }, 0);
  const revenuePerHour = totalLoggedHours ? recentWeek.filter((movement) => movement.type === 'income').reduce((sum, movement) => sum + movementAmountInSettings(movement, movement.amount + movement.tip, data.settings), 0) / totalLoggedHours : 0;

  return <>
    <div className="page-heading"><div><div className="date-overline"><span className="date-pulse" />LECTURA DE TU ACTIVIDAD</div><h1>Lo que dicen <span>tus datos.</span></h1><p>Una mirada simple a cómo rinde tu esfuerzo.</p></div><div className="analytics-period-pill"><Activity size={15} /> Resumen de tu actividad</div></div>
    <section className="analytics-hero"><div className="analytics-hero-copy"><span className="card-eyebrow light-eyebrow"><Sparkles size={13} /> TU ACTIVIDAD, EN PERSPECTIVA</span><h2>El trabajo se nota.<br /><span>Los números también.</span></h2><p>Has registrado <strong>{rows.length} movimientos</strong> y recorrido <strong>{summary.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</strong>. Cada registro ayuda a contar tu historia con claridad.</p></div><div className="analytics-hero-metrics"><div><span>Ganancia libre registrada</span><strong>{formatMoney(summary.net, data.settings.currency)}</strong><small>después de costos anotados</small></div><div className="analytics-hero-orb"><TrendingUp size={24} /></div><span className="analytics-hero-spark spark-a">✦</span><span className="analytics-hero-spark spark-b">✧</span></div></section>
    <div className="analytics-metric-grid"><article className="analytics-metric"><div className="analytics-metric-icon analytics-blue"><ArrowDownLeft size={17} /></div><span>Promedio por servicio</span><strong>{formatMoney(perTrip, data.settings.currency)}</strong><small>En los últimos 7 días</small></article><article className="analytics-metric"><div className="analytics-metric-icon analytics-green"><Footprints size={17} /></div><span>Rendimiento por km</span><strong>{formatMoney(summary.km ? summary.gross / summary.km : 0, data.settings.currency)}<small>/ km</small></strong><small>Promedio de tus registros</small></article><article className="analytics-metric"><div className="analytics-metric-icon analytics-orange"><BadgePercent size={17} /></div><span>Comisiones anotadas</span><strong>{formatMoney(totalCommission, data.settings.currency)}</strong><small>Según tu configuración actual</small></article><article className="analytics-metric"><div className="analytics-metric-icon analytics-purple"><Clock3 size={17} /></div><span>Estimado por hora</span><strong>{formatMoney(revenuePerHour, data.settings.currency)}</strong><small>Según los horarios registrados</small></article></div>
    <div className="dashboard-grid analytics-grid"><section className="panel analytics-chart-panel"><div className="panel-heading"><div><span className="panel-kicker">TU RITMO</span><h2>Ganancia libre por día</h2></div><span className="chart-range-label">{formatShortDate(week[0]?.date || new Date())} — hoy</span></div><div className="analytics-chart">{week.map((day, index) => <div className={`analytics-chart-col${day.active ? ' active' : ''}`} key={index}><span className="analytics-bar-tip">{day.net > 0 ? formatMoney(day.net, data.settings.currency, { compact: true }) : ''}</span><div className="analytics-bar-track"><span style={{ height: `${Math.max(day.net > 0 ? 7 : 2, Math.max(day.net, 0) / maxNet * 100)}%` }} /></div><span className="analytics-bar-label">{day.label}</span></div>)}</div><div className="chart-axis"><span><span className="legend-dot legend-indigo" /> Neto estimado</span><span>Inicio de semana: {data.settings.weekStartsOn === 1 ? 'lunes' : 'domingo'}</span></div></section>
      <section className="panel best-day-panel"><div className="panel-heading"><div><span className="panel-kicker">TU MEJOR JORNADA</span><h2>Un buen día se reconoce</h2></div><div className="best-day-icon"><TrendingUp size={17} /></div></div>{bestDay ? <div className="best-day-content"><span className="best-day-date">{formatShortDate(bestDay.date, true)}</span><strong>{formatMoney(bestDay.net, data.settings.currency)}</strong><span className="best-day-caption">de ganancia libre · {bestDay.records} movimientos</span><div className="best-day-quote">“Cada jornada deja una pista de lo que funciona para ti.”</div></div> : <div className="compact-empty"><p>Todavía no hay jornadas para comparar. Empieza con un registro.</p></div>}</section></div>
    <section className="panel platform-table-panel"><div className="panel-heading"><div><span className="panel-kicker">CANALES DE TRABAJO</span><h2>Cómo rinde cada uno</h2></div><span className="table-caption">Tu actividad registrada</span></div>{platformStats.length ? <div className="responsive-table-wrap"><table className="platform-table"><thead><tr><th>Plataforma / canal</th><th>Servicios</th><th>Ingresos + propinas</th><th>Km registrados</th><th>Libre estimado</th></tr></thead><tbody>{platformStats.map((platform) => <tr key={platform.id}><td><span className="table-platform"><span className="platform-color-mark" style={{ backgroundColor: platform.color }}>{platform.badge}</span><strong>{platform.name}</strong></span></td><td>{platform.count}</td><td>{formatMoney(platform.gross, data.settings.currency)}</td><td>{platform.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</td><td className="table-positive">{formatMoney(platform.net, data.settings.currency)}</td></tr>)}</tbody></table></div> : <div className="empty-state"><div className="empty-icon"><Activity size={19} /></div><strong>Tu primera lectura empieza con un registro.</strong><p>Registra una jornada para comparar tus canales de trabajo.</p></div>}<div className="analytics-disclaimer"><span><Sparkles size={14} /> Datos estimados a partir de los movimientos que registraste.</span><span>Estos datos no son asesoría financiera.</span></div></section>
  </>;
}
