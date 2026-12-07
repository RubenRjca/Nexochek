import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CalendarDays, ChevronDown, Filter, Search, SlidersHorizontal } from 'lucide-react';
import { MovementForm, type MovementDraft } from '../components/MovementForm';
import { MovementList } from '../components/MovementList';
import { useFinance } from '../context/FinanceContext';
import { useCurrentDate } from '../hooks/useCurrentDate';
import { formatMoney, formatShortDate, isSameDay, localDateKey, sumMovements } from '../lib/format';
import { paymentMethodLabel } from '../lib/paymentMethods';
import type { Movement, MovementType } from '../types';

function searchKey(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export default function HistoryPage() {
  const { data, addMovement, updateMovement, removeMovement } = useFinance();
  const [range, setRange] = useState('30');
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const [movementOpen, setMovementOpen] = useState(false);
  const [initialType, setInitialType] = useState<MovementType>('income');
  const [editingMovement, setEditingMovement] = useState<Movement | undefined>();
  const today = useCurrentDate();
  const now = Date.now();
  const cutoff = useMemo(() => {
    if (range === 'all') return undefined;
    const date = new Date(now);
    date.setDate(date.getDate() - Number(range));
    return date;
  }, [range, now]);
  const normalizedQuery = searchKey(query.trim());
  const filtered = useMemo(() => data.movements.filter((movement) => {
    const movementTime = new Date(movement.createdAt).getTime();
    const dateOk = Number.isFinite(movementTime) && (!cutoff || (movementTime >= cutoff.getTime() && movementTime <= now));
    const typeOk = kind === 'all' || movement.type === kind;
    const platform = data.settings.platforms.find((item) => item.id === movement.platformId)?.name || '';
    const searchableText = `${movement.note || ''} ${movement.category || ''} ${platform} ${paymentMethodLabel(movement.paymentMethod, data.settings.country)}`;
    const textOk = !normalizedQuery || searchKey(searchableText).includes(normalizedQuery);
    return dateOk && typeOk && textOk;
  }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), [data.movements, data.settings.platforms, data.settings.country, cutoff, kind, normalizedQuery, now]);
  const total = useMemo(() => sumMovements(filtered, data.settings), [filtered, data.settings]);
  const grouped = useMemo(() => {
    const groups = new Map<string, Movement[]>();
    filtered.forEach((movement) => {
      const key = localDateKey(movement.createdAt);
      const group = groups.get(key);
      if (group) group.push(movement);
      else groups.set(key, [movement]);
    });
    return Array.from(groups.entries());
  }, [filtered]);
  const openForm = (type: MovementType) => { setInitialType(type); setEditingMovement(undefined); setMovementOpen(true); };
  const editMovement = (movement: Movement) => { setInitialType(movement.type); setEditingMovement(movement); setMovementOpen(true); };
  const closeForm = () => { setMovementOpen(false); setEditingMovement(undefined); };
  const save = (draft: MovementDraft) => { if (editingMovement) updateMovement(editingMovement.id, draft); else addMovement(draft); };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return <>
    <div className="page-heading"><div><div className="date-overline"><span className="date-pulse" />LO QUE YA DEJASTE REGISTRADO</div><h1>Tu camino, <span>en orden.</span></h1><p>Vuelve sobre tus movimientos y mira el recorrido completo.</p></div><button className="button button-primary" onClick={() => openForm('income')}><ArrowDownLeft size={16} /> Nuevo movimiento</button></div>
    <section className="history-summary"><div className="history-summary-icon"><CalendarDays size={20} /></div><div><span>Ganancia libre del periodo</span><strong>{formatMoney(total.net, data.settings.currency)}</strong></div><div className="history-summary-divider" /><div className="history-summary-quick"><span><ArrowDownLeft size={13} />Ingresos</span><strong>{formatMoney(total.gross + total.tips, data.settings.currency)}</strong></div><div className="history-summary-quick"><span><ArrowUpRight size={13} />{data.settings.wearCostPerKm > 0 ? 'Gastos y costos operativos' : 'Gastos + comisiones'}</span><strong>{formatMoney(total.expenses + total.commissions + total.wear, data.settings.currency)}</strong></div></section>
    <section className="panel history-panel"><div className="history-toolbar"><div><span className="panel-kicker">REGISTRO PERSONAL</span><h2>Historial de movimientos <span className="activity-count">{filtered.length}</span></h2></div><div className="history-filters"><div className="select-with-icon"><Filter size={14} /><select aria-label="Filtrar por periodo" value={range} onChange={(event) => setRange(event.target.value)}><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option><option value="all">Todo el historial</option></select><ChevronDown size={13} /></div><div className="select-with-icon"><SlidersHorizontal size={14} /><select aria-label="Filtrar por tipo" value={kind} onChange={(event) => setKind(event.target.value)}><option value="all">Todos</option><option value="income">Ingresos</option><option value="expense">Gastos</option></select><ChevronDown size={13} /></div></div></div><div className="history-search"><Search size={16} /><input ref={searchRef} aria-label="Buscar por nota, canal, categoría o forma de pago" placeholder="Buscar movimiento…" value={query} onChange={(event) => setQuery(event.target.value)} /><span>⌘ K</span></div>
      {grouped.length ? <div className="history-groups">{grouped.map(([key, rows]) => { const date = new Date(`${key}T12:00:00`); const label = isSameDay(date, today) ? 'Hoy' : formatShortDate(date); const daySummary = sumMovements(rows, data.settings); return <section className="history-day" key={key}><div className="history-day-heading"><div><span className="history-day-dot" /><strong>{label}</strong><small>{new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' }).format(date)}</small></div><span className="history-day-net">{formatMoney(daySummary.net, data.settings.currency)} <small>libre</small></span></div><MovementList movements={rows} settings={data.settings} onRemove={removeMovement} onEdit={editMovement} /></section>; })}</div> : <div className="empty-state history-empty"><div className="empty-icon"><Search size={19} /></div><strong>No encontramos movimientos.</strong><p>Prueba con otro periodo o anota un nuevo movimiento.</p><button className="button button-soft" onClick={() => openForm('income')}>Registrar movimiento</button></div>}
    </section><div className="history-privacy"><span><span className="sync-dot" /> Tu historial pertenece a tu cuenta.</span><span>{range === 'all' ? 'Todos los periodos' : `Últimos ${range} días`}</span></div>
    {movementOpen && <MovementForm onClose={closeForm} onSave={save} settings={data.settings} initialType={initialType} initialMovement={editingMovement} />}
  </>;
}
