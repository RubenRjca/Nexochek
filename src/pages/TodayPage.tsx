import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, Building2, CalendarDays, CreditCard, Footprints, GripVertical, RotateCcw, Settings2, Star, Target, TrendingUp } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { MovementForm, type MovementDraft } from '../components/MovementForm';
import { MovementList } from '../components/MovementList';
import { QuickMovementEntry } from '../components/QuickMovementEntry';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { useBackNavigation } from '../context/BackButtonContext';
import { useCurrentDate } from '../hooks/useCurrentDate';
import { COUNTRIES } from '../data/defaults';
import { countWorkdays, formatLongDate, formatMoney, formatShortDate, isSameDay, localDateKey, startOfWeek, sumMovements } from '../lib/format';
import type { Movement, MovementType, Platform } from '../types';

const ALL_COMPANIES = 'all';
const ALL_COMPANIES_COLOR = '#7568dc';
const WEEKDAY_LABELS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DEFAULT_TODAY_CARD_ORDER = ['companies', 'entry', 'net', 'activity', 'financial', 'weekly'] as const;
type TodayCardId = typeof DEFAULT_TODAY_CARD_ORDER[number];
type DropSide = 'before' | 'after';
const TODAY_CARD_LABELS: Record<TodayCardId, string> = {
  companies: 'empresas',
  entry: 'registro rápido',
  net: 'ganancia libre',
  activity: 'actividad de hoy',
  financial: 'ingresos y gastos',
  weekly: 'rendimiento semanal',
};

interface TodayCardDragState {
  cardId: TodayCardId;
  pointerId: number;
  startX: number;
  startY: number;
  active: boolean;
  overId?: TodayCardId;
  side?: DropSide;
}

interface TodayDropMarker {
  cardId: TodayCardId;
  side: DropSide;
}

type DailyCompanyFilter = string;

function isTodayCardId(value: unknown): value is TodayCardId {
  return typeof value === 'string' && (DEFAULT_TODAY_CARD_ORDER as readonly string[]).includes(value);
}

function readTodayCardOrder(storageKey: string): TodayCardId[] {
  const fallback = [...DEFAULT_TODAY_CARD_ORDER];
  if (typeof window === 'undefined') return fallback;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!Array.isArray(parsed)) return fallback;
    const saved = parsed.filter(isTodayCardId);
    return [...new Set(saved), ...fallback.filter((cardId) => !saved.includes(cardId))];
  } catch {
    return fallback;
  }
}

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
  const { data, exchangeRates, syncStatus, pendingSyncCount, addMovement, updateMovement, removeMovement } = useFinance();
  const { hasBackDismissals } = useBackNavigation();
  const location = useLocation();
  const navigate = useNavigate();
  const pendingDetailedFormRef = useRef(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const [initialType, setInitialType] = useState<MovementType>('income');
  const [initialPlatformId, setInitialPlatformId] = useState<string | undefined>();
  const [editingMovement, setEditingMovement] = useState<Movement | undefined>();
  const [selectedPlatformId, setSelectedPlatformId] = useState<DailyCompanyFilter>(ALL_COMPANIES);
  const [entryPlatformId, setEntryPlatformId] = useState(() => data.settings.platforms.find((platform) => platform.favorite)?.id || data.settings.platforms[0]?.id || 'particular');
  const today = useCurrentDate();
  const todayKey = localDateKey(today);
  const orderStorageKey = `nexochek.today-card-order.v1.${user?.id || 'anonymous'}`;
  const [cardOrder, setCardOrder] = useState<TodayCardId[]>([...DEFAULT_TODAY_CARD_ORDER]);
  const [loadedOrderKey, setLoadedOrderKey] = useState('');
  const [draggingCard, setDraggingCard] = useState<TodayCardId | null>(null);
  const [dropMarker, setDropMarker] = useState<TodayDropMarker | null>(null);
  const cardDrag = useRef<TodayCardDragState | null>(null);
  const todayMovements = useMemo(() => data.movements
    .filter((movement) => localDateKey(movement.createdAt) === todayKey)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), [data.movements, todayKey]);
  const selectedPlatform = selectedPlatformId === ALL_COMPANIES
    ? undefined
    : data.settings.platforms.find((platform) => platform.id === selectedPlatformId);
  const weekStartsOn = data.settings.weekStartsOn === 0 ? 0 : 1;
  const entryPlatform = data.settings.platforms.find((platform) => platform.id === entryPlatformId) || data.settings.platforms[0];
  const activeColor = selectedPlatform?.color || ALL_COMPANIES_COLOR;
  const activeAccentStyle = { '--company-color': activeColor } as CSSProperties;
  const visibleMovements = useMemo(() => selectedPlatform
    ? todayMovements.filter((movement) => movement.platformId === selectedPlatform.id)
    : todayMovements, [selectedPlatform, todayMovements]);
  const dailySummary = useMemo(() => sumMovements(visibleMovements, data.settings), [visibleMovements, data.settings]);
  const overallSummary = useMemo(() => sumMovements(todayMovements, data.settings), [todayMovements, data.settings]);
  const accumulatedWorkdays = useMemo(() => countWorkdays(data.movements), [data.movements]);
  const orderedPlatforms = useMemo(() => [...data.settings.platforms].sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite))), [data.settings.platforms]);
  const platformMovementCounts = useMemo(() => todayMovements.reduce((counts, movement) => {
    counts.set(movement.platformId, (counts.get(movement.platformId) || 0) + 1);
    return counts;
  }, new Map<string, number>()), [todayMovements]);
  const usesPlatformGoal = Boolean(selectedPlatform && typeof selectedPlatform.dailyGoal === 'number' && Number.isFinite(selectedPlatform.dailyGoal));
  const configuredDailyGoal = usesPlatformGoal ? selectedPlatform?.dailyGoal : data.settings.dailyGoal;
  const dailyGoal = Number(configuredDailyGoal);
  const hasDailyGoal = Number.isFinite(dailyGoal) && dailyGoal > 0;
  const goalProgressPercent = hasDailyGoal ? (dailySummary.net / dailyGoal) * 100 : 0;
  const goalProgressWidth = Math.max(0, Math.min(100, goalProgressPercent));
  const displayedGoalProgress = Math.round(goalProgressWidth);
  const goalSource = usesPlatformGoal ? 'meta propia' : 'meta general';
  const goalDescription = !hasDailyGoal
    ? usesPlatformGoal
      ? `La meta propia de ${selectedPlatform?.name || 'esta empresa'} no está activa. Define un monto mayor que cero en Ajustes.`
      : 'Configura una meta diaria general en Ajustes para ver tu avance.'
    : dailySummary.net >= dailyGoal
      ? `¡Meta alcanzada! Llevas ${formatMoney(dailySummary.net, data.settings.currency)} de ${formatMoney(dailyGoal, data.settings.currency)}${dailySummary.net > dailyGoal ? ` · ${formatMoney(dailySummary.net - dailyGoal, data.settings.currency)} por encima` : ''} · ${goalSource}.`
      : `Llevas ${formatMoney(dailySummary.net, data.settings.currency)} de ${formatMoney(dailyGoal, data.settings.currency)} · te faltan ${formatMoney(dailyGoal - dailySummary.net, data.settings.currency)} · ${goalSource}.`;
  const region = COUNTRIES[data.settings.country];
  const localExchangeRate = exchangeRates[data.settings.country]?.rate
    || (data.settings.currency === region.currency ? data.settings.exchangeRate : region.initialRate);

  useEffect(() => {
    if (!data.settings.platforms.some((platform) => platform.id === entryPlatformId)) {
      setEntryPlatformId(data.settings.platforms.find((platform) => platform.favorite)?.id || data.settings.platforms[0]?.id || 'particular');
    }
    if (selectedPlatformId !== ALL_COMPANIES && !data.settings.platforms.some((platform) => platform.id === selectedPlatformId)) {
      setSelectedPlatformId(ALL_COMPANIES);
    }
  }, [data.settings.platforms, entryPlatformId, selectedPlatformId]);

  useEffect(() => {
    setCardOrder(readTodayCardOrder(orderStorageKey));
    setLoadedOrderKey(orderStorageKey);
  }, [orderStorageKey]);

  useEffect(() => {
    if (loadedOrderKey !== orderStorageKey) return;
    try { localStorage.setItem(orderStorageKey, JSON.stringify(cardOrder)); }
    catch { /* The order remains usable in this session if storage is unavailable. */ }
  }, [cardOrder, loadedOrderKey, orderStorageKey]);

  const selectPlatform = (platformId: DailyCompanyFilter) => {
    setSelectedPlatformId(platformId);
    if (platformId !== ALL_COMPANIES) setEntryPlatformId(platformId);
  };

  const changeEntryPlatform = (platformId: string) => {
    setEntryPlatformId(platformId);
    if (selectedPlatformId !== ALL_COMPANIES) setSelectedPlatformId(platformId);
  };

  const openForm = useCallback((type: MovementType, platformId?: string) => {
    setInitialType(type);
    setInitialPlatformId(platformId || entryPlatform?.id || data.settings.platforms[0]?.id);
    setEditingMovement(undefined);
    setMovementOpen(true);
  }, [data.settings.platforms, entryPlatform?.id]);

  useEffect(() => {
    const openDetailedMovement = () => openForm('income');
    window.addEventListener('nexochek:open-detailed-movement', openDetailedMovement);
    return () => window.removeEventListener('nexochek:open-detailed-movement', openDetailedMovement);
  }, [openForm]);

  useEffect(() => {
    if (new URLSearchParams(location.search).get('form') !== 'movement') return;
    pendingDetailedFormRef.current = true;
    navigate('/app', { replace: true });
  }, [location.search, navigate]);

  useEffect(() => {
    if (!pendingDetailedFormRef.current || location.search) return;
    pendingDetailedFormRef.current = false;
    openForm('income');
  }, [location.search, openForm]);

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
    const weekStartDate = startOfWeek(today, weekStartsOn);
    const configuredGoal = selectedPlatform && typeof selectedPlatform.dailyGoal === 'number' && Number.isFinite(selectedPlatform.dailyGoal)
      ? selectedPlatform.dailyGoal
      : data.settings.dailyGoal;
    const dailyGoal = Number(configuredGoal);
    const hasDailyGoal = Number.isFinite(dailyGoal) && dailyGoal > 0;
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStartDate);
      date.setDate(weekStartDate.getDate() + index);
      const rows = data.movements.filter((movement) => isSameDay(movement.createdAt, date)
        && (!selectedPlatform || movement.platformId === selectedPlatform.id));
      const summary = sumMovements(rows, data.settings);
      const progressPercent = hasDailyGoal ? Math.max(0, (summary.net / dailyGoal) * 100) : 0;
      return {
        date,
        label: WEEKDAY_LABELS[date.getDay()],
        net: summary.net,
        records: rows.length,
        isToday: isSameDay(date, today),
        dailyGoal,
        hasDailyGoal,
        progressPercent,
        progressWidth: Math.min(100, progressPercent),
      };
    });
  }, [data.movements, data.settings, selectedPlatform, today, weekStartsOn]);
  const weeklyRange = `${formatShortDate(weeklyDays[0]?.date || today)} — ${formatShortDate(weeklyDays[6]?.date || today)}`;

  const resetCardOrder = () => setCardOrder([...DEFAULT_TODAY_CARD_ORDER]);

  const moveCardByKeyboard = (cardId: TodayCardId, direction: -1 | 1) => {
    setCardOrder((current) => {
      const from = current.indexOf(cardId);
      const to = Math.max(0, Math.min(current.length - 1, from + direction));
      if (from === to) return current;
      const next = [...current];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };

  const startCardDrag = (cardId: TodayCardId, event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    cardDrag.current = {
      cardId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
  };

  const moveCardDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = cardDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 7) {
      drag.active = true;
      setDraggingCard(drag.cardId);
    }
    if (!drag.active) return;
    event.preventDefault();
    const underPointer = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-today-card]');
    const targetId = underPointer?.dataset.todayCard;
    if (!underPointer || !isTodayCardId(targetId) || targetId === drag.cardId) {
      drag.overId = undefined;
      drag.side = undefined;
      setDropMarker(null);
      return;
    }
    const rect = underPointer.getBoundingClientRect();
    const side: DropSide = event.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
    drag.overId = targetId;
    drag.side = side;
    setDropMarker({ cardId: targetId, side });
  };

  const endCardDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = cardDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.active && drag.overId && drag.side) {
      setCardOrder((current) => {
        const next = current.filter((cardId) => cardId !== drag.cardId);
        const targetIndex = next.indexOf(drag.overId as TodayCardId);
        if (targetIndex < 0) return current;
        next.splice(targetIndex + (drag.side === 'after' ? 1 : 0), 0, drag.cardId);
        return next;
      });
    }
    cardDrag.current = null;
    setDraggingCard(null);
    setDropMarker(null);
  };

  const cancelCardDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (cardDrag.current?.pointerId !== event.pointerId) return;
    cardDrag.current = null;
    setDraggingCard(null);
    setDropMarker(null);
  };

  const dashboardCards: Record<TodayCardId, ReactNode> = {
    companies: <section className="panel quick-company-panel" aria-label="Pestañas de empresa">
      <div className="panel-heading">
        <div><span className="panel-kicker">TUS EMPRESAS</span><h2>Elige tu vista de hoy</h2></div>
        <span className="company-selection-hint">Filtra movimientos y meta</span>
      </div>
      <div className="company-tabs" role="group" aria-label="Filtrar Hoy por empresa">
        <button className={`company-tab company-tab-all${selectedPlatformId === ALL_COMPANIES ? ' is-selected' : ''}`} type="button" aria-pressed={selectedPlatformId === ALL_COMPANIES} onClick={() => selectPlatform(ALL_COMPANIES)} style={{ '--company-color': ALL_COMPANIES_COLOR } as CSSProperties}>
          <span className="company-tab-badge"><Building2 size={17} /></span><span className="company-tab-copy"><strong>TODAS</strong><small>{todayMovements.length} mov.</small></span>
        </button>
        {orderedPlatforms.map((platform) => {
          const selected = selectedPlatformId === platform.id;
          const count = platformMovementCounts.get(platform.id) || 0;
          return <button className={`company-tab${selected ? ' is-selected' : ''}`} type="button" aria-pressed={selected} key={platform.id} onClick={() => selectPlatform(platform.id)} style={{ '--company-color': platform.color } as CSSProperties}>
            <span className="company-tab-badge">{platform.favorite ? <span className="company-tab-favorite-mark" title="Favorita" aria-hidden="true"><Star size={9} fill="currentColor" /></span> : null}{companyBadge(platform)}</span>
            <span className="company-tab-copy"><strong>{platform.name}</strong><small>{count} {count === 1 ? 'mov.' : 'movs.'}</small></span>
          </button>;
        })}
        <Link className="company-tab company-tab-manage" to="/app/settings#platforms" replace={hasBackDismissals} aria-label="Gestionar empresas">
          <span className="company-tab-badge"><Settings2 size={16} /></span><span className="company-tab-copy"><strong>Gestionar</strong><small>Editar empresas</small></span>
        </Link>
      </div>
      <div className="company-selection-hint company-selection-hint-mobile">Esta selección filtra movimientos y meta. «Registrar en» define la empresa del nuevo movimiento.</div>
    </section>,
    entry: <QuickMovementEntry settings={data.settings} platformId={entryPlatform?.id || 'particular'} movements={data.movements} syncStatus={syncStatus} pendingSyncCount={pendingSyncCount} onPlatformChange={changeEntryPlatform} onSave={saveQuickMovement} />,
    net: <section className="today-net-section" aria-label={selectedPlatform ? `Resumen de ${selectedPlatform.name} de hoy` : 'Resumen de todas las empresas de hoy'}>
      <article className="net-card today-company-summary" style={activeAccentStyle}>
        <div className="net-card-bg-orb" />
        <div className="net-card-top">
          <div>
            <span className="card-eyebrow light-eyebrow"><span className="card-eyebrow-dot" style={{ backgroundColor: activeColor }} /> GANANCIA LIBRE REAL DE HOY <span className="today-summary-scope">{selectedPlatform?.name || 'TODAS'}</span></span>
            <div className="net-amount">{formatMoney(dailySummary.net, data.settings.currency)}</div>
            {data.settings.currency === 'USD' && <span className="net-usd-reference">Equivalente local: {formatMoney(dailySummary.net * localExchangeRate, region.currency)} <span>· 1 USD = {formatMoney(localExchangeRate, region.currency)}</span></span>}
            <span className="net-card-note">{region.flag} {data.settings.currency} <span>·</span> ingresos + propinas − gastos − comisiones{data.settings.wearCostPerKm > 0 ? ' − desgaste' : ''}{dailySummary.maintenanceReserve > 0 ? ' − reserva de mantenimiento' : ''}</span>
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
        <div className="today-maintenance-summary">
          <span>Reserva de mantenimiento <strong>{formatMoney(dailySummary.maintenanceReserve, data.settings.currency)}</strong></span>
          <span>Jornadas acumuladas <strong>{accumulatedWorkdays}</strong></span>
        </div>
        <div className="today-goal-progress">
          <div className="today-goal-heading"><span><Target size={15} />{selectedPlatform && usesPlatformGoal ? `Meta de ${selectedPlatform.name}` : 'Meta diaria general'}{hasDailyGoal ? ` · ${formatMoney(dailyGoal, data.settings.currency)}` : ''}</span><strong>{hasDailyGoal ? `${displayedGoalProgress}%` : 'Sin meta'}</strong></div>
          <div className="today-goal-track" role="progressbar" aria-label={`Progreso hacia ${selectedPlatform && usesPlatformGoal ? `la meta de ${selectedPlatform.name}` : 'la meta diaria general'}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, displayedGoalProgress)} aria-valuetext={hasDailyGoal ? `${displayedGoalProgress}% de ${formatMoney(dailyGoal, data.settings.currency)}` : 'Sin meta diaria configurada'}><span style={{ width: `${goalProgressWidth}%`, backgroundColor: activeColor }} /></div>
          <small>{goalDescription}</small>
        </div>
        <div className="net-card-decoration" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      </article>
    </section>,
    activity: <section className="panel activity-panel today-activity-panel">
      <div className="panel-heading">
        <div><span className="panel-kicker">HOY · {visibleMovements.length} {visibleMovements.length === 1 ? 'MOVIMIENTO' : 'MOVIMIENTOS'} · {selectedPlatform?.name || 'TODAS LAS EMPRESAS'}</span><h2>Actividad de hoy</h2></div>
        <Link className="panel-action" to="/app/history" replace={hasBackDismissals}>Ver historial <ArrowRight size={14} /></Link>
      </div>
      <MovementList movements={visibleMovements} settings={data.settings} onEdit={editMovement} onRemove={removeMovement} />
    </section>,
    financial: <section className="today-financial-section" aria-label="Totales generales de todas las empresas">
      <div className="today-section-heading"><div><span className="panel-kicker">CONSOLIDADO GENERAL · TODAS LAS EMPRESAS</span><h2>Ingresos y gastos de hoy</h2></div><span className="today-all-count">{todayMovements.length} {todayMovements.length === 1 ? 'movimiento' : 'movimientos'}</span></div>
      <div className="overview-side overview-side-clean today-financial-summary">
        <article className="overview-stat"><div className="overview-stat-icon stat-indigo"><CreditCard size={18} /></div><div><span>Ingreso digital</span><strong>{formatMoney(overallSummary.digitalIncome, data.settings.currency)}</strong></div></article>
        <article className="overview-stat"><div className="overview-stat-icon stat-mint"><Banknote size={18} /></div><div><span>Ingreso efectivo</span><strong>{formatMoney(overallSummary.cashIncome, data.settings.currency)}</strong></div></article>
        <article className="overview-stat"><div className="overview-stat-icon stat-indigo"><ArrowDownLeft size={18} /></div><div><span>Ingresos + propina</span><strong>{formatMoney(overallSummary.gross + overallSummary.tips, data.settings.currency)}</strong></div></article>
        <article className="overview-stat"><div className="overview-stat-icon stat-coral"><ArrowUpRight size={18} /></div><div><span>Gastos anotados</span><strong>{formatMoney(overallSummary.expenses, data.settings.currency)}</strong></div></article>
        <article className="overview-stat"><div className="overview-stat-icon stat-coral"><TrendingUp size={18} /></div><div><span>Reserva mantenimiento</span><strong>{formatMoney(overallSummary.maintenanceReserve, data.settings.currency)}</strong></div></article>
      </div>
      <div className="today-all-net"><TrendingUp size={16} /><span>Ganancia libre real general</span><strong>{formatMoney(overallSummary.net, data.settings.currency)}</strong></div>
    </section>,
    weekly: <section className="panel today-weekly-panel" style={activeAccentStyle} aria-label={`Rendimiento de la semana calendario desde ${WEEKDAY_LABELS[weekStartsOn]} a ${WEEKDAY_LABELS[(weekStartsOn + 6) % 7]}; ciclo de meta de ${data.settings.weekCycleDays} días`}>
      <div className="panel-heading">
        <div><span className="panel-kicker"><CalendarDays size={13} />RENDIMIENTO SEMANAL · {WEEKDAY_LABELS[weekStartsOn].toUpperCase()} A {WEEKDAY_LABELS[(weekStartsOn + 6) % 7].toUpperCase()}</span><h2>Tu semana, de un vistazo</h2><p>{weeklyRange} · {selectedPlatform?.name || 'todas las empresas'} · ciclo de meta: {data.settings.weekCycleDays} días</p></div>
        <div className="today-weekly-scope"><span style={{ backgroundColor: activeColor }} />{selectedPlatform?.name || 'TODAS'}</div>
      </div>
      <div className="today-weekly-chart" role="list" aria-label="Ganancia libre y avance diario hacia la meta de esta semana">
        {weeklyDays.map((day) => {
          const progressLabel = day.hasDailyGoal ? `${Math.round(day.progressWidth)}%` : 'Sin meta';
          const goalLabel = day.hasDailyGoal ? formatMoney(day.dailyGoal, data.settings.currency, { compact: true }) : '—';
          const accessibleLabel = `${day.label} ${day.date.getDate()} · neto ${formatMoney(day.net, data.settings.currency)} · ${day.hasDailyGoal ? `meta diaria ${formatMoney(day.dailyGoal, data.settings.currency)}, progreso ${progressLabel}` : 'meta diaria sin configurar'} · ${day.records} movimientos`;
          return <div className={`today-weekly-day${day.isToday ? ' is-today' : ''}${day.net < 0 ? ' is-negative' : ''}`} role="listitem" key={day.label} title={accessibleLabel}>
            <span className="today-weekly-goal-label" aria-label={day.hasDailyGoal ? `Meta diaria ${formatMoney(day.dailyGoal, data.settings.currency)}` : 'Sin meta diaria'}>{goalLabel}</span>
            <div className="today-weekly-rail" role="progressbar" aria-label={`Progreso del ${day.label} hacia la meta diaria`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={day.hasDailyGoal ? Math.round(day.progressWidth) : 0} aria-valuetext={day.hasDailyGoal ? `${progressLabel} de ${formatMoney(day.dailyGoal, data.settings.currency)}` : 'Sin meta diaria configurada'}><span style={{ height: `${day.hasDailyGoal ? day.progressWidth : 0}%`, backgroundColor: activeColor }} /></div>
            <strong>{day.label}</strong>
            <span className="today-weekly-progress-label">{progressLabel}</span>
            <small className="today-weekly-date">{day.date.getDate()}</small>
          </div>;
        })}
      </div>
      <div className="today-weekly-foot"><span><span style={{ backgroundColor: activeColor }} /> Avance de ganancia libre hacia la meta diaria</span><span>7 días calendario · ciclo de meta de {data.settings.weekCycleDays} días.</span></div>
    </section>,
  };

  return <>
    <div className="page-heading today-heading">
      <div>
        <div className="date-overline"><span className="date-pulse" />{formatLongDate(today)}</div>
        <h1>{greeting()}, <span>{user?.name?.split(' ')[0] || 'qué bueno verte'}</span></h1>
        <p>{visibleMovements.length ? `${visibleMovements.length} movimientos${selectedPlatform ? ` en ${selectedPlatform.name}` : ' en tu jornada'}.` : selectedPlatform ? `Tu jornada en ${selectedPlatform.name} está lista para comenzar.` : 'Tu jornada está lista para comenzar.'}</p>
      </div>
      {cardOrder.some((cardId, index) => cardId !== DEFAULT_TODAY_CARD_ORDER[index]) && <button className="today-order-reset" type="button" onClick={resetCardOrder} aria-label="Restaurar el orden original de los bloques" title="Restaurar orden"><RotateCcw size={15} /></button>}
    </div>
    <div className="today-dashboard-cards" role="list" aria-label="Ventanas principales de Hoy">
      {cardOrder.map((cardId) => <div
        className={`today-dashboard-card${draggingCard === cardId ? ' is-dragging' : ''}${dropMarker?.cardId === cardId ? ` is-drop-${dropMarker.side}` : ''}`}
        data-today-card={cardId}
        role="listitem"
        key={cardId}
      >
        <div className="today-card-handlebar">
          <button
            className="today-card-grip"
            type="button"
            aria-label={`Reordenar ${TODAY_CARD_LABELS[cardId]}. Mantén pulsado y arrastra; usa las flechas arriba y abajo.`}
            aria-keyshortcuts="ArrowUp ArrowDown"
            title={`Mantén pulsado y arrastra para mover ${TODAY_CARD_LABELS[cardId]}`}
            onPointerDown={(event) => startCardDrag(cardId, event)}
            onPointerMove={moveCardDrag}
            onPointerUp={endCardDrag}
            onPointerCancel={cancelCardDrag}
            onLostPointerCapture={cancelCardDrag}
            onKeyDown={(event) => {
              if (event.key === 'ArrowUp') { event.preventDefault(); moveCardByKeyboard(cardId, -1); }
              if (event.key === 'ArrowDown') { event.preventDefault(); moveCardByKeyboard(cardId, 1); }
            }}
          ><GripVertical size={15} /></button>
        </div>
        {dashboardCards[cardId]}
      </div>)}
    </div>

    {movementOpen && <MovementForm onClose={closeForm} onSave={saveForm} settings={data.settings} initialType={initialType} initialPlatformId={initialPlatformId} initialMovement={editingMovement} />}
  </>;
}
