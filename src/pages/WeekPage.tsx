import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Footprints, Plus, Target, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MovementForm, type MovementDraft } from '../components/MovementForm';
import { MovementList } from '../components/MovementList';
import { useFinance } from '../context/FinanceContext';
import { useCurrentDate } from '../hooks/useCurrentDate';
import { getWeekBuckets, getPeriodMovements } from '../lib/analytics';
import { formatMoney, formatShortDate, sumMovements } from '../lib/format';
import type { Movement, MovementType } from '../types';

export default function WeekPage() {
  const { data, addMovement, updateMovement, removeMovement } = useFinance();
  const [movementOpen, setMovementOpen] = useState(false);
  const [initialType, setInitialType] = useState<MovementType>('income');
  const [editingMovement, setEditingMovement] = useState<Movement | undefined>();
  const [weekOffset, setWeekOffset] = useState(0);
  const today = useCurrentDate();

  const viewingDate = useMemo(() => {
    const date = new Date(today);
    date.setDate(date.getDate() + weekOffset * 7);
    return date;
  }, [today, weekOffset]);
  const rows = useMemo(() => getPeriodMovements(data.movements, 'weekly', data.settings.weekStartsOn, viewingDate), [data.movements, data.settings.weekStartsOn, viewingDate]);
  const summary = useMemo(() => sumMovements(rows, data.settings), [rows, data.settings]);
  const buckets = useMemo(() => getWeekBuckets(data.movements, data.settings, viewingDate), [data.movements, data.settings, viewingDate]);
  const maxValue = Math.max(1, ...buckets.map((day) => Math.abs(day.net)));
  const rangeLabel = `${formatShortDate(buckets[0]?.date || viewingDate)} — ${formatShortDate(buckets[6]?.date || viewingDate)}`;
  const weeklyGoal = Number.isFinite(data.settings.weeklyGoal) ? Math.max(0, data.settings.weeklyGoal) : 0;
  const hasWeeklyGoal = weeklyGoal > 0;
  const weeklyGoalProgress = hasWeeklyGoal ? Math.max(0, Math.min(100, (summary.net / weeklyGoal) * 100)) : 0;
  const displayedWeeklyGoalProgress = Math.round(weeklyGoalProgress);
  const weeklyGoalReached = hasWeeklyGoal && summary.net >= weeklyGoal;
  const weeklyGoalRemaining = Math.max(0, weeklyGoal - summary.net);
  const weeklyGoalDescription = !hasWeeklyGoal
    ? 'Configura una meta semanal positiva en Ajustes para ver tu avance.'
    : weeklyGoalReached
      ? 'Qué buena semana. Tu esfuerzo rindió.'
      : 'para llegar a tu objetivo.';
  const weekLabel = weekOffset === 0 ? 'Esta semana' : weekOffset === -1 ? 'Semana pasada' : `Hace ${Math.abs(weekOffset)} semanas`;
  const platformBreakdown = useMemo(() => data.settings.platforms.map((platform) => {
    const platformRows = rows.filter((movement) => movement.platformId === platform.id);
    const incomeRows = platformRows.filter((movement) => movement.type === 'income');
    return {
      ...platform,
      value: sumMovements(platformRows, data.settings).net,
      count: incomeRows.length,
    };
  }).filter((platform) => platform.count).sort((a, b) => b.value - a.value), [data.settings, rows]);

  const openForm = (type: MovementType) => { setInitialType(type); setEditingMovement(undefined); setMovementOpen(true); };
  const editMovement = (movement: Movement) => { setInitialType(movement.type); setEditingMovement(movement); setMovementOpen(true); };
  const closeForm = () => { setMovementOpen(false); setEditingMovement(undefined); };
  const save = (draft: MovementDraft) => { if (editingMovement) updateMovement(editingMovement.id, draft); else addMovement(draft); };

  return <>
    <div className="page-heading"><div><div className="date-overline"><span className="date-pulse" />{rangeLabel}</div><h1>Tu semana, <span>con perspectiva.</span></h1><p>Lo que hiciste, lo que rindió y lo que queda por delante.</p></div><div className="page-heading-actions"><button className="button button-primary" onClick={() => openForm('income')}><Plus size={17} /> Registrar movimiento</button></div></div>
    <section className="week-summary-strip">
      <div className="week-summary-highlight"><span><TrendingUp size={15} /> GANANCIA LIBRE</span><strong>{formatMoney(summary.net, data.settings.currency)}</strong><small>{summary.net > 0 ? 'Estás construyendo un buen ritmo.' : 'Cada registro es un nuevo comienzo.'}</small></div>
      <div className="week-summary-item"><span><ArrowDownLeft size={15} /> Ingresos + propina</span><strong>{formatMoney(summary.gross + summary.tips, data.settings.currency)}</strong><small>{summary.incomeCount} servicios</small></div>
      <div className="week-summary-item"><span><ArrowUpRight size={15} /> Gastos anotados</span><strong>{formatMoney(summary.expenses, data.settings.currency)}</strong><small>{summary.commissions ? `${formatMoney(summary.commissions, data.settings.currency)} en comisiones` : 'Sin comisiones'}{summary.wear > 0 ? ` · ${formatMoney(summary.wear, data.settings.currency)} en desgaste` : ''}</small></div>
      <div className="week-summary-item"><span><Footprints size={15} /> Distancia</span><strong>{summary.km.toLocaleString('es', { maximumFractionDigits: 1 })} <small>km</small></strong><small>En servicios registrados</small></div>
    </section>

    <section className="panel weekly-goal-card" aria-label="Progreso de meta semanal">
      <div className="weekly-goal-copy"><span className="panel-kicker"><Target size={13} /> META SEMANAL</span><strong>{!hasWeeklyGoal ? 'Meta sin configurar' : weeklyGoalReached ? '¡Meta semanal alcanzada!' : 'Cada jornada te acerca.'}</strong><span>{!hasWeeklyGoal || weeklyGoalReached ? weeklyGoalDescription : <><strong className="weekly-goal-remaining">{formatMoney(weeklyGoalRemaining, data.settings.currency)}</strong>{' '}{weeklyGoalDescription}</>}</span></div>
      <div className="weekly-goal-meter">
        <div><strong className="weekly-goal-accumulated">{formatMoney(summary.net, data.settings.currency)}</strong><span>{hasWeeklyGoal ? <>de <strong className="weekly-goal-target">{formatMoney(weeklyGoal, data.settings.currency)}</strong> · {displayedWeeklyGoalProgress}%</> : 'Meta semanal sin configurar'}</span></div>
        <div className="weekly-goal-track" role="progressbar" aria-label="Progreso hacia la meta semanal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={displayedWeeklyGoalProgress} aria-valuetext={hasWeeklyGoal ? `${displayedWeeklyGoalProgress}% de ${formatMoney(weeklyGoal, data.settings.currency)}` : 'Sin meta semanal configurada'}><span style={{ width: `${weeklyGoalProgress}%` }} /></div>
      </div>
      <Link className="panel-action weekly-goal-action" to="/app/settings#goals">Ajustar meta <ChevronRight size={14} /></Link>
    </section>

    <div className="dashboard-grid week-page-grid">
      <section className="panel week-chart-panel">
        <div className="panel-heading"><div><span className="panel-kicker">GANANCIA LIBRE POR DÍA</span><h2>Así se movió tu semana</h2></div><div className="chart-nav"><button type="button" aria-label="Semana anterior" title="Semana anterior" onClick={() => setWeekOffset((offset) => offset - 1)}><ChevronLeft size={16} /></button><span>{weekLabel}</span><button type="button" aria-label="Semana siguiente" title="Semana siguiente" disabled={weekOffset === 0} onClick={() => setWeekOffset((offset) => Math.min(0, offset + 1))}><ChevronRight size={16} /></button></div></div>
        <div className="large-bar-chart" role="list" aria-label="Ganancia libre diaria">
          {buckets.map((day) => {
            const height = day.net === 0 ? 2 : Math.max(8, (Math.abs(day.net) / maxValue) * 100);
            return <div className={`large-chart-col${day.active ? ' active' : ''}${day.net < 0 ? ' is-negative' : ''}`} role="listitem" key={day.date.toDateString()} aria-label={`${day.label} ${day.date.getDate()}: ${formatMoney(day.net, data.settings.currency)}, ${day.records} movimientos`}>
              <span className="large-chart-tip">{day.net !== 0 ? formatMoney(day.net, data.settings.currency, { compact: true }) : '—'}</span>
              <div className="large-chart-track"><span style={{ height: `${height}%`, ...(day.net < 0 ? { backgroundColor: '#d7726b' } : {}) }} /></div>
              <span className="large-chart-day">{day.label}</span><span className="large-chart-date">{day.date.getDate()}</span>
            </div>;
          })}
        </div>
        <div className="chart-axis"><span><span className="legend-dot legend-indigo" />Ganancia libre</span><span>Los días sin movimiento quedan en cero.</span></div>
      </section>
      <section className="panel platform-breakdown"><div className="panel-heading"><div><span className="panel-kicker">TUS CANALES</span><h2>¿Qué te rindió?</h2></div><Link to="/app/settings#platforms" className="panel-icon-link" title="Configurar canales" aria-label="Configurar canales"><ArrowRight size={15} /></Link></div>{platformBreakdown.length ? <div className="platform-rank-list">{platformBreakdown.map((platform, index) => <div className="platform-rank" key={platform.id}><span className="rank-number">{String(index + 1).padStart(2, '0')}</span><span className="platform-color-mark" style={{ backgroundColor: platform.color }}>{platform.badge}</span><div className="rank-copy"><strong>{platform.name}</strong><small>{platform.count} {platform.count === 1 ? 'servicio' : 'servicios'}</small></div><strong className={`rank-value${platform.value < 0 ? ' is-negative' : ''}`}>{formatMoney(platform.value, data.settings.currency)}</strong></div>)}</div> : <div className="compact-empty"><span className="empty-icon"><TrendingUp size={18} /></span><p>Los canales que uses aparecerán aquí.</p></div>}<div className="platform-breakdown-foot"><span>Gastos, comisiones y desgaste asignados incluidos</span><Link to="/app/settings#platforms">Editar canales <ChevronRight size={13} /></Link></div></section>
    </div>

    <section className="panel activity-panel week-activity"><div className="panel-heading"><div><span className="panel-kicker">MOVIMIENTOS DEL PERIODO</span><h2>Todo lo que registraste</h2></div><span className="result-count">{rows.length} {rows.length === 1 ? 'movimiento' : 'movimientos'}</span></div><MovementList movements={rows} settings={data.settings} onRemove={removeMovement} onEdit={editMovement} limit={8} />{rows.length > 8 && <Link className="load-more-link" to="/app/history">Ver los {rows.length - 8} movimientos restantes <ArrowRight size={14} /></Link>}</section>
    <div className="period-tip"><CalendarDays size={16} /><span>Tu semana empieza el <strong>{data.settings.weekStartsOn === 1 ? 'lunes' : 'domingo'}</strong>, según tus preferencias.</span><Link to="/app/settings#goals">Ajustar <ChevronRight size={13} /></Link></div>
    {movementOpen && <MovementForm onClose={closeForm} onSave={save} settings={data.settings} initialType={initialType} initialMovement={editingMovement} />}
  </>;
}
