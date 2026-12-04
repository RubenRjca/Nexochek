import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, Building2, CalendarDays, CreditCard, Footprints, Plus, Target, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MovementForm, type MovementDraft } from '../components/MovementForm';
import { MovementList } from '../components/MovementList';
import { QuickMovementEntry } from '../components/QuickMovementEntry';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { COUNTRIES } from '../data/defaults';
import { formatLongDate, formatMoney, formatShortDate, isSameDay, localDateKey, startOfWeek, sumMovements } from '../lib/format';
import type { Movement, MovementType, Platform } from '../types';

const ALL_COMPANIES = 'all';
const ALL_COMPANIES_COLOR = '#7568dc';
const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

type DailyCompanyFilter = string;

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

function companyBadge(platform: Platform) {
  return platform.logoData ? <img src={platform.logoData} alt="" draggable={false} /> : platform.badge;
}

export default function TodayPage() {
  const { user } = useAuth();
  const { data, addMovement, updateMovement, removeMovement } = useFinance();
  const [movementOpen, setMovementOpen] = useState(false);
  const [initialType, setInitialType] = useState<MovementType>('income');
  const [initialPlatformId, setInitialPlatformId] = useState<string | undefined>();
  const [editingMovement, setEditingMovement] = useState<Movement | undefined>();
  const [selectedPlatformId, setSelectedPlatformId] = useState<DailyCompanyFilter>(data.settings.platforms[0]?.id || ALL_COMPANIES);
  const [entryPlatformId, setEntryPlatformId] = useState(data.settings.platforms[0]?.id || 'particular');
  const todayKey = localDateKey(new Date());
  const today = new Date();
  const todayMovements = useMemo(() => data.movements
    .filter((movement) => localDateKey(movement.createdAt) === todayKey)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), [data.movements, todayKey]);
  const selectedPlatform = selectedPlatformId === ALL_COMPANIES
    ? undefined
    : data.settings.platforms.find((platform) => platform.id === selectedPlatformId);
  const entryPlatform = data.settings.platforms.find((platform) => platform.id === entryPlatformId) || data.settings.platforms[0];
  const activeColor = selectedPlatform?.color || ALL_COMPANIES_COLOR;
  const activeAccentStyle = { '--company-color': activeColor } as CSSProperties;
  const visibleMovements = useMemo(() => selectedPlatform
    ? todayMovements.filter((movement) => movement.platformId === selectedPlatform.id)
    : todayMovements, [selectedPlatform, todayMovements]);
  const dailySummary = useMemo(() => sumMovements(visibleMovements, data.settings), [visibleMovements, data.settings]);
  const overallSummary = useMemo(() => sumMovements(todayMovements, data.settings), [todayMovements, data.settings]);
  const dailyGoal = selectedPlatform?.dailyGoal ?? data.settings.dailyGoal;
  const hasDailyGoal = dailyGoal > 0;
  const goalProgress = hasDailyGoal ? Math.min(100, Math.max(0, (dailySummary.net / dailyGoal) * 100)) : 0;
  const favorites = data.settings.platforms.filter((platform) => platform.favorite);
  const region = COUNTRIES[data.settings.country];

  useEffect(() => {
    if (!data.settings.platforms.some((platform) => platform.id === entryPlatformId)) {
      setEntryPlatformId(data.settings.platforms[0]?.id || 'particular');
    }
    if (selectedPlatformId !== ALL_COMPANIES && !data.settings.platforms.some((platform) => platform.id === selectedPlatformId)) {
      setSelectedPlatformId(data.settings.platforms[0]?.id || ALL_COMPANIES);
    }
  }, [data.settings.platforms, entryPlatformId, selectedPlatformId]);

  const selectPlatform = (platformId: DailyCompanyFilter) => {
    setSelectedPlatformId(platformId);
    if (platformId !== ALL_COMPANIES) setEntryPlatformId(platformId);
  };

  const changeEntryPlatform = (platformId: string) => {
    setEntryPlatformId(platformId);
    if (selectedPlatformId !== ALL_COMPANIES) setSelectedPlatformId(platformId);
  };

  const focusQuickAmount = () => window.requestAnimationFrame(() => document.getElementById('quick-entry-amount')?.focus());
  const quickSelectPlatform = (platformId: string) => {
    selectPlatform(platformId);
    focusQuickAmount();
  };

  const openForm = (type: MovementType, platformId?: string) => {
    setInitialType(type);
    setInitialPlatformId(platformId || entryPlatform?.id || data.settings.platforms[0]?.id);
    setEditingMovement(undefined);
    setMovementOpen(true);
  };
  const editMovement = (movement: Movement) => {
    setInitialType(movement.type);
    setInitialPlatformId(undefined);
    setEditingMovement(movement);
    setMovementOpen(true);
  };
  const closeForm = () => { setMovementOpen(false); setEditingMovement(undefined); };
  const saveForm = (draft: MovementDraft) => {
    if (editingMovement) updateMovement(editingMovement.id, draft);
    else addMovement(draft);
  };
  const saveQuickMovement = (draft: MovementDraft) => addMovement(draft);

  const weeklyDays = useMemo(() => {
    const monday = startOfWeek(new Date(), 1);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);
      const rows = data.movements.filter((movement) => isSameDay(movement.createdAt, date)
        && (!selectedPlatform || movement.platformId === selectedPlatform.id));
      const summary = sumMovements(rows, data.settings);
      return { date, label: WEEKDAY_LABELS[index], net: summary.net, records: rows.length, isToday: isSameDay(date, today) };
    });
  }, [data.movements, data.settings, selectedPlatform, todayKey]);
  const weeklyMax = Math.max(1, ...weeklyDays.map((day) => Math.max(day.net, 0)));
  const weeklyRange = `${formatShortDate(weeklyDays[0]?.date || today)} — ${formatShortDate(weeklyDays[6]?.date || today)}`;

  return <>
    <div className="page-heading today-heading">
      <div>
        <div className="date-overline"><span className="date-pulse" />{formatLongDate(today)}</div>
        <h1>{greeting()}, <span>{user?.name?.split(' ')[0] || 'qué bueno verte'}</span></h1>
        <p>{visibleMovements.length ? `${visibleMovements.length} movimientos${selectedPlatform ? ` en ${selectedPlatform.name}` : ' en tu jornada'}.` : selectedPlatform ? `Tu jornada en ${selectedPlatform.name} está lista para comenzar.` : 'Tu jornada está lista para comenzar.'}</p>
      </div>
    </div>

    <section className="panel quick-company-panel" aria-label="Pestañas de empresa">
      <div className="panel-heading">
        <div><span className="panel-kicker">TUS EMPRESAS</span><h2>Elige tu vista de hoy</h2></div>
        <Link className="panel-action" to="/app/settings#platforms">Editar empresas <ArrowRight size={14} /></Link>
      </div>
      <div className="company-tabs" role="tablist" aria-label="Filtrar Hoy por empresa">
        <button className={`company-tab company-tab-all${selectedPlatformId === ALL_COMPANIES ? ' is-selected' : ''}`} type="button" role="tab" aria-selected={selectedPlatformId === ALL_COMPANIES} onClick={() => selectPlatform(ALL_COMPANIES)} style={{ '--company-color': ALL_COMPANIES_COLOR } as CSSProperties}>
          <span className="company-tab-badge"><Building2 size={17} /></span><span className="company-tab-copy"><strong>TODAS</strong><small>{todayMovements.length} mov.</small></span>
        </button>
        {data.settings.platforms.map((platform) => {
          const selected = selectedPlatformId === platform.id;
          const count = todayMovements.filter((movement) => movement.platformId === platform.id).length;
          return <button className={`company-tab${selected ? ' is-selected' : ''}`} type="button" role="tab" aria-selected={selected} key={platform.id} onClick={() => selectPlatform(platform.id)} style={{ '--company-color': platform.color } as CSSProperties}>
            <span className="company-tab-badge">{companyBadge(platform)}</span>
            <span className="company-tab-copy"><strong>{platform.name}</strong><small>{count} {count === 1 ? 'mov.' : 'movs.'}</small></span>
          </button>;
        })}
      </div>
      {favorites.length ? <div className="favorite-shortcut-block"><span className="favorite-shortcut-label">ACCESO DIRECTO A FAVORITAS</span><div className="favorite-platforms" aria-label="Empresas favoritas">{favorites.map((platform) => <button className={`favorite-platform-button${selectedPlatformId === platform.id ? ' is-current' : ''}`} key={platform.id} type="button" style={{ '--favorite-color': platform.color } as CSSProperties} aria-pressed={selectedPlatformId === platform.id} onClick={() => quickSelectPlatform(platform.id)}><span className="favorite-platform-badge">{companyBadge(platform)}</span><span>{platform.name}</span><Plus size={15} /></button>)}</div></div> : <div className="favorites-empty">Fija tus empresas frecuentes con la estrella en Ajustes para tenerlas aquí.<Link to="/app/settings#platforms">Configurar favoritos <ArrowRight size={13} /></Link></div>}
    </section>

    <QuickMovementEntry settings={data.settings} platformId={entryPlatform?.id || 'particular'} onPlatformChange={changeEntryPlatform} onSave={saveQuickMovement} onOpenDetails={() => openForm('income', entryPlatform?.id)} />

    <section className="today-net-section" aria-label={selectedPlatform ? `Resumen de ${selectedPlatform.name} de hoy` : 'Resumen de todas las empresas de hoy'}>
      <article className="net-card today-company-summary" style={activeAccentStyle}>
        <div className="net-card-bg-orb" />
        <div className="net-card-top">
          <div>
            <span className="card-eyebrow light-eyebrow"><span className="card-eyebrow-dot" style={{ backgroundColor: activeColor }} /> GANANCIA LIBRE DE HOY <span className="today-summary-scope">{selectedPlatform?.name || 'TODAS'}</span></span>
            <div className="net-amount">{formatMoney(dailySummary.net, data.settings.currency)}</div>
            <span className="net-card-note">{region.flag} {data.settings.currency} <span>·</span> ingresos + propinas − gastos − comisiones{data.settings.wearCostPerKm > 0 ? ' − desgaste' : ''}</span>
          </div>
          <div className="today-company-summary-badge" aria-label={selectedPlatform ? `Color de ${selectedPlatform.name}` : 'Resumen consolidado'} style={{ backgroundColor: selectedPlatform ? `${activeColor}28` : 'rgba(117,104,220,.23)', color: selectedPlatform ? activeColor : '#c9c2ff', borderColor: `${activeColor}58` }}>
            {selectedPlatform ? companyBadge(selectedPlatform) : <Building2 size={22} />}
          </div>
        </div>
        <div className="today-company-kpis">
          <div><span>Ingresos + propina</span><strong>{formatMoney(dailySummary.gross + dailySummary.tips, data.settings.currency)}</strong></div>
          <div><span>Registros</span><strong>{visibleMovements.length}</strong></div>
          <div><span>Servicios / viajes</span><strong>{dailySummary.incomeCount}</strong></div>
          <div><span>Distancia</span><strong><Footprints size={14} />{dailySummary.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</strong></div>
        </div>
        <div className="today-goal-progress">
          <div className="today-goal-heading"><span><Target size={15} />{selectedPlatform?.dailyGoal ? `Meta de ${selectedPlatform.name}` : selectedPlatform ? 'Meta diaria general' : 'Meta diaria general'}</span><strong>{hasDailyGoal ? `${Math.round(goalProgress)}%` : 'Sin meta'}</strong></div>
          <div className="today-goal-track" role="progressbar" aria-label={`Progreso hacia la meta diaria${selectedPlatform ? ` de ${selectedPlatform.name}` : ''}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(goalProgress)}><span style={{ width: `${goalProgress}%`, backgroundColor: activeColor }} /></div>
          <small>{hasDailyGoal ? dailySummary.net >= dailyGoal ? `¡Meta alcanzada! ${formatMoney(dailyGoal, data.settings.currency)} · ${selectedPlatform?.dailyGoal ? 'meta propia' : 'meta general'}` : `${formatMoney(Math.max(0, dailyGoal - dailySummary.net), data.settings.currency)} para llegar a ${formatMoney(dailyGoal, data.settings.currency)} · ${selectedPlatform?.dailyGoal ? 'meta propia' : 'meta general'}` : 'Configura una meta diaria en Ajustes para ver tu avance.'}</small>
        </div>
        <div className="net-card-decoration" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      </article>
    </section>

    <section className="panel activity-panel today-activity-panel">
      <div className="panel-heading">
        <div><span className="panel-kicker">HOY · {visibleMovements.length} {visibleMovements.length === 1 ? 'MOVIMIENTO' : 'MOVIMIENTOS'} · {selectedPlatform?.name || 'TODAS LAS EMPRESAS'}</span><h2>Actividad de hoy</h2></div>
        <Link className="panel-action" to="/app/history">Ver historial <ArrowRight size={14} /></Link>
      </div>
      <MovementList movements={visibleMovements} settings={data.settings} onEdit={editMovement} onRemove={removeMovement} />
    </section>

    <section className="today-financial-section" aria-label="Totales generales de todas las empresas">
      <div className="today-section-heading"><div><span className="panel-kicker">CONSOLIDADO GENERAL · TODAS LAS EMPRESAS</span><h2>Ingresos y gastos de hoy</h2></div><span className="today-all-count">{todayMovements.length} {todayMovements.length === 1 ? 'movimiento' : 'movimientos'}</span></div>
      <div className="overview-side overview-side-clean today-financial-summary">
        <article className="overview-stat"><div className="overview-stat-icon stat-indigo"><CreditCard size={18} /></div><div><span>Ingreso digital</span><strong>{formatMoney(overallSummary.digitalIncome, data.settings.currency)}</strong></div></article>
        <article className="overview-stat"><div className="overview-stat-icon stat-mint"><Banknote size={18} /></div><div><span>Ingreso efectivo</span><strong>{formatMoney(overallSummary.cashIncome, data.settings.currency)}</strong></div></article>
        <article className="overview-stat"><div className="overview-stat-icon stat-indigo"><ArrowDownLeft size={18} /></div><div><span>Ingresos + propina</span><strong>{formatMoney(overallSummary.gross + overallSummary.tips, data.settings.currency)}</strong></div></article>
        <article className="overview-stat"><div className="overview-stat-icon stat-coral"><ArrowUpRight size={18} /></div><div><span>Gastos anotados</span><strong>{formatMoney(overallSummary.expenses, data.settings.currency)}</strong></div></article>
      </div>
      <div className="today-all-net"><TrendingUp size={16} /><span>Ganancia libre general</span><strong>{formatMoney(overallSummary.net, data.settings.currency)}</strong></div>
    </section>

    <section className="panel today-weekly-panel" style={activeAccentStyle} aria-label="Rendimiento semanal de lunes a domingo">
      <div className="panel-heading">
        <div><span className="panel-kicker"><CalendarDays size={13} />RENDIMIENTO SEMANAL · LUNES A DOMINGO</span><h2>Tu semana, de un vistazo</h2><p>{weeklyRange} · {selectedPlatform?.name || 'todas las empresas'}</p></div>
        <div className="today-weekly-scope"><span style={{ backgroundColor: activeColor }} />{selectedPlatform?.name || 'TODAS'}</div>
      </div>
      <div className="today-weekly-chart" role="list" aria-label="Ganancia libre diaria esta semana">
        {weeklyDays.map((day) => {
          const height = day.net > 0 ? Math.max(8, (day.net / weeklyMax) * 100) : 3;
          return <div className={`today-weekly-day${day.isToday ? ' is-today' : ''}${day.net < 0 ? ' is-negative' : ''}`} role="listitem" key={day.label} title={`${day.label} ${day.date.getDate()} · ${formatMoney(day.net, data.settings.currency)} · ${day.records} movimientos`}>
            <span className="today-weekly-value">{day.net !== 0 ? formatMoney(day.net, data.settings.currency, { compact: true }) : '—'}</span>
            <div className="today-weekly-rail"><span style={{ height: `${height}%`, backgroundColor: day.net < 0 ? '#d7726b' : activeColor }} /></div>
            <strong>{day.label}</strong><small>{day.date.getDate()}</small>
          </div>;
        })}
      </div>
      <div className="today-weekly-foot"><span><span style={{ backgroundColor: activeColor }} /> Ganancia libre por día</span><span>La gráfica sigue la empresa seleccionada.</span></div>
    </section>

    {movementOpen && <MovementForm onClose={closeForm} onSave={saveForm} settings={data.settings} initialType={initialType} initialPlatformId={initialPlatformId} initialMovement={editingMovement} />}
  </>;
}
