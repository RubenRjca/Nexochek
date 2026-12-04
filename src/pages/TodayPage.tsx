import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, ChevronRight, CircleDollarSign, Flame, Gauge, Plus, Sparkles, Target, Wallet, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MovementForm, type MovementDraft } from '../components/MovementForm';
import { MovementList } from '../components/MovementList';
import { ProgressRing } from '../components/ProgressRing';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { getWeekBuckets, getPeriodMovements } from '../lib/analytics';
import { formatLongDate, formatMoney, formatShortDate, formatUsd, isSameDay, sumMovements } from '../lib/format';
import { COUNTRIES } from '../data/defaults';
import type { MovementType } from '../types';

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

export default function TodayPage() {
  const { user } = useAuth();
  const { data, addMovement, removeMovement } = useFinance();
  const [movementOpen, setMovementOpen] = useState(false);
  const [initialType, setInitialType] = useState<MovementType>('income');
  const today = new Date();
  const todayMovements = useMemo(() => data.movements.filter((movement) => isSameDay(movement.createdAt, today)), [data.movements]);
  const summary = sumMovements(todayMovements, data.settings);
  const week = getWeekBuckets(data.movements, data.settings);
  const todayStats = getPeriodMovements(data.movements, 'daily', data.settings.weekStartsOn);
  const maxNet = Math.max(1, ...week.map((day) => Math.max(day.net, 0)));
  const goalProgress = Math.min(100, Math.max(0, (summary.net / Math.max(1, data.settings.dailyGoal)) * 100));
  const comparison = summary.net > 0 ? 'Una jornada más clara empieza con cada registro.' : 'Tu jornada está lista para comenzar.';
  const region = COUNTRIES[data.settings.country];
  const reminderDate = data.settings.reminderDate ? new Date(`${data.settings.reminderDate}T00:00:00`) : null;
  const reminderIsDue = Boolean(reminderDate && reminderDate.getTime() <= new Date(new Date().setHours(0, 0, 0, 0)).getTime());

  const openForm = (type: MovementType) => { setInitialType(type); setMovementOpen(true); };
  const save = (draft: MovementDraft) => { addMovement(draft); };

  return <>
    <div className="page-heading today-heading"><div><div className="date-overline"><span className="date-pulse" />{formatLongDate(today)}</div><h1>{greeting()}, <span>{user?.name?.split(' ')[0] || 'qué bueno verte'}</span></h1><p>{comparison}</p></div><div className="page-heading-actions"><button className="button button-soft" onClick={() => openForm('expense')}><ArrowUpRight size={16} /> Anotar gasto</button><button className="button button-primary" onClick={() => openForm('income')}><Plus size={17} /> Registrar ingreso</button></div></div>
    <section className="today-overview">
      <article className="net-card"><div className="net-card-bg-orb" /><div className="net-card-top"><div><span className="card-eyebrow light-eyebrow"><span className="card-eyebrow-dot" /> LO QUE TE QUEDA HOY</span><div className="net-amount">{formatMoney(summary.net, data.settings.currency)}</div><span className="net-card-note">Ganancia libre real <span>·</span> {region.flag} {data.settings.currency}</span><span className="net-usd-reference">≈ {formatUsd(data.settings.exchangeRate ? summary.net / data.settings.exchangeRate : 0)} USD de referencia · tasa manual</span></div><div className="net-symbol"><CircleDollarSign size={25} /></div></div><div className="net-card-bottom"><div className="net-stat"><span>Tras comisiones y gastos</span><strong><span className="net-progress-track"><span style={{ width: `${summary.gross ? Math.min(100, (summary.net / summary.gross) * 100) : 0}%` }} /></span>{summary.gross ? `${Math.round((summary.net / summary.gross) * 100)}%` : '—'}</strong></div><span className="net-card-shine"><Sparkles size={13} /> Lo que sí te queda</span></div><div className="net-card-decoration" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div></article>
      <div className="overview-side"><article className="overview-stat"><div className="overview-stat-icon stat-indigo"><ArrowDownLeft size={17} /></div><div><span>Ingresos brutos</span><strong>{formatMoney(summary.gross, data.settings.currency)}</strong><small>{summary.incomeCount} {summary.incomeCount === 1 ? 'servicio' : 'servicios'}</small></div></article><article className="overview-stat"><div className="overview-stat-icon stat-coral"><ArrowUpRight size={17} /></div><div><span>Gastos de hoy</span><strong>{formatMoney(summary.expenses, data.settings.currency)}</strong><small>{summary.expenses ? 'Ya descontados' : 'Sin gastos registrados'}</small></div></article><article className="overview-stat"><div className="overview-stat-icon stat-mint"><Flame size={17} /></div><div><span>Propinas</span><strong>{formatMoney(summary.tips, data.settings.currency)}</strong><small>Todo suma</small></div></article></div>
    </section>

    <div className="dashboard-grid today-grid"><section className="panel goal-panel"><div className="panel-heading"><div><span className="panel-kicker">OBJETIVO DIARIO</span><h2>Un paso a la vez</h2></div><span className="panel-heading-icon"><Target size={17} /></span></div><div className="goal-main"><div className="goal-ring-wrap"><ProgressRing value={summary.net} max={data.settings.dailyGoal} size={94} stroke={7} color="var(--accent)" /><div className="goal-ring-label"><strong>{Math.round(goalProgress)}<small>%</small></strong><span>del objetivo</span></div></div><div className="goal-copy"><span>Meta de hoy</span><strong>{formatMoney(data.settings.dailyGoal, data.settings.currency)}</strong><p>{summary.net >= data.settings.dailyGoal ? '¡Meta superada! Qué buena jornada.' : `${formatMoney(Math.max(0, data.settings.dailyGoal - summary.net), data.settings.currency)} para llegar a tu meta.`}</p></div></div><div className="goal-progress-bar"><span style={{ width: `${goalProgress}%` }} /></div><div className="goal-foot"><span><Gauge size={14} /> Ganancia libre acumulada</span><button className="inline-link" onClick={() => openForm('income')}>Sumar ingreso <ChevronRight size={14} /></button></div></section>
      <section className="panel week-glance-panel"><div className="panel-heading"><div><span className="panel-kicker">TU RITMO, ESTA SEMANA</span><h2>Un vistazo al camino</h2></div><Link className="panel-action" to="/app/week">Ver semana <ArrowRight size={14} /></Link></div><div className="week-glance-chart" aria-label="Ganancia libre de los últimos siete días">{week.map((day, index) => <div className={`week-glance-col${day.active ? ' active' : ''}`} key={index} title={`${day.label}: ${formatMoney(day.net, data.settings.currency)}`}><span className="week-bar-value">{day.net > 0 ? formatMoney(day.net, data.settings.currency, { compact: true }) : ''}</span><div className="week-glance-track"><span style={{ height: `${Math.max(day.net > 0 ? 12 : 4, (Math.max(day.net, 0) / maxNet) * 100)}%` }} /></div><span className="week-glance-label">{day.label}</span></div>)}</div><div className="week-glance-foot"><span><span className="legend-dot legend-indigo" /> Ganancia libre</span><span>{formatShortDate(week[0]?.date || today, true)} — hoy</span></div></section>
    </div>

    <section className="panel activity-panel"><div className="panel-heading"><div><span className="panel-kicker">LA JORNADA DE HOY</span><h2>Actividad reciente <span className="activity-count">{todayStats.length}</span></h2></div><Link className="panel-action" to="/app/history">Ver historial <ArrowRight size={14} /></Link></div><MovementList movements={todayMovements} settings={data.settings} onRemove={removeMovement} limit={5} /><div className="activity-add-row"><span><Wallet size={14} /> Un registro te ayuda a ver el panorama completo.</span><button className="inline-link" onClick={() => openForm('income')}><Plus size={14} /> Agregar registro</button></div></section>

    {data.settings.reminder && <section className={`vehicle-reminder-card${reminderIsDue ? ' is-due' : ''}`}><span className="vehicle-reminder-icon"><Wrench size={16} /></span><div><span className="panel-kicker">RECORDATORIO DE ACTIVIDAD</span><strong>{data.settings.reminder}</strong><span>{reminderDate ? `${reminderIsDue ? 'Fecha sugerida' : 'Programado para'} · ${formatLongDate(reminderDate)}` : 'Puedes programar una fecha desde Ajustes.'}</span></div><Link className="panel-action" to="/app/settings#goals">Ajustar <ChevronRight size={14} /></Link></section>}

    <div className="today-bottom-note"><span className="bottom-note-icon"><CalendarDays size={16} /></span><p><strong>Tu ritmo es único.</strong> Nexochek cuenta tus semanas desde el {data.settings.weekStartsOn === 1 ? 'lunes' : 'domingo'}.</p><Link to="/app/settings">Cambiar en Ajustes <ChevronRight size={14} /></Link></div>
    {movementOpen && <MovementForm onClose={() => setMovementOpen(false)} onSave={save} settings={data.settings} initialType={initialType} />}
  </>;
}
