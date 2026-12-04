import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, Bike, CreditCard, Plus, WalletCards } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MovementForm, type MovementDraft } from '../components/MovementForm';
import { MovementList } from '../components/MovementList';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { COUNTRIES } from '../data/defaults';
import { formatLongDate, formatMoney, isSameDay, sumMovements } from '../lib/format';
import type { Movement, MovementType } from '../types';

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

export default function TodayPage() {
  const { user } = useAuth();
  const { data, addMovement, updateMovement, removeMovement } = useFinance();
  const [movementOpen, setMovementOpen] = useState(false);
  const [initialType, setInitialType] = useState<MovementType>('income');
  const [initialPlatformId, setInitialPlatformId] = useState<string | undefined>();
  const [editingMovement, setEditingMovement] = useState<Movement | undefined>();
  const [selectedPlatformId, setSelectedPlatformId] = useState(data.settings.platforms[0]?.id || 'particular');
  const today = new Date();
  const todayMovements = useMemo(() => data.movements.filter((movement) => isSameDay(movement.createdAt, today)), [data.movements]);
  const summary = sumMovements(todayMovements, data.settings);
  const region = COUNTRIES[data.settings.country];
  const favorites = data.settings.platforms.filter((platform) => platform.favorite);

  useEffect(() => {
    if (!data.settings.platforms.some((platform) => platform.id === selectedPlatformId)) {
      setSelectedPlatformId(data.settings.platforms[0]?.id || 'particular');
    }
  }, [data.settings.platforms, selectedPlatformId]);

  const openForm = (type: MovementType, platformId?: string) => {
    setInitialType(type);
    setInitialPlatformId(platformId || selectedPlatformId);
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
  const save = (draft: MovementDraft) => {
    if (editingMovement) updateMovement(editingMovement.id, draft);
    else addMovement(draft);
  };

  return <>
    <div className="page-heading today-heading">
      <div><div className="date-overline"><span className="date-pulse" />{formatLongDate(today)}</div><h1>{greeting()}, <span>{user?.name?.split(' ')[0] || 'qué bueno verte'}</span></h1><p>{todayMovements.length ? `${todayMovements.length} movimientos en tu jornada.` : 'Tu jornada está lista para comenzar.'}</p></div>
    </div>

    <section className="panel quick-company-panel" aria-label="Empresas y registro rápido">
      <div className="panel-heading"><div><span className="panel-kicker">TUS EMPRESAS</span><h2>Acceso rápido</h2></div><Link className="panel-action" to="/app/settings#platforms">Editar favoritos <ArrowRight size={14} /></Link></div>
      {favorites.length ? <div className="favorite-platforms" aria-label="Empresas favoritas">{favorites.map((platform) => <button className="favorite-platform-button" key={platform.id} type="button" style={{ '--favorite-color': platform.color } as CSSProperties} onClick={() => openForm('income', platform.id)}><span className="favorite-platform-badge">{platform.badge}</span><span>{platform.name}</span><Plus size={14} /></button>)}</div> : <div className="favorites-empty">Fija tus empresas frecuentes con la estrella en Ajustes para tenerlas aquí.<Link to="/app/settings#platforms">Configurar favoritos <ArrowRight size={13} /></Link></div>}
      <div className="company-selector-row"><label className="company-selector-label"><Bike size={16} /><span className="sr-only">Seleccionar empresa o servicio</span><select aria-label="Empresa o servicio" value={selectedPlatformId} onChange={(event) => setSelectedPlatformId(event.target.value)}>{data.settings.platforms.map((platform) => <option key={platform.id} value={platform.id}>{platform.name}</option>)}</select></label><button className="button button-primary company-register-button" type="button" onClick={() => openForm('income', selectedPlatformId)}><Plus size={16} /> Registrar movimiento</button></div>
    </section>

    <section className="today-net-section" aria-label="Ganancia libre de hoy">
      <article className="net-card"><div className="net-card-bg-orb" /><div className="net-card-top"><div><span className="card-eyebrow light-eyebrow"><span className="card-eyebrow-dot" /> GANANCIA LIBRE DE HOY</span><div className="net-amount">{formatMoney(summary.net, data.settings.currency)}</div><span className="net-card-note">{region.flag} {data.settings.currency} <span>·</span> ingresos + propinas − gastos − comisiones</span></div><div className="net-symbol"><WalletCards size={24} /></div></div><div className="net-card-bottom"><div className="net-stat"><span>Después de comisiones y gastos</span><strong>{summary.incomeCount} {summary.incomeCount === 1 ? 'servicio' : 'servicios'}</strong></div></div><div className="net-card-decoration" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div></article>
    </section>

    <section className="panel activity-panel today-activity-panel"><div className="panel-heading"><div><span className="panel-kicker">HOY · {todayMovements.length} {todayMovements.length === 1 ? 'MOVIMIENTO' : 'MOVIMIENTOS'}</span><h2>Actividad de hoy</h2></div><Link className="panel-action" to="/app/history">Ver historial <ArrowRight size={14} /></Link></div><MovementList movements={todayMovements} settings={data.settings} onEdit={editMovement} onRemove={removeMovement} /></section>

    <section className="overview-side overview-side-clean today-financial-summary" aria-label="Ingresos y gastos de hoy">
      <article className="overview-stat"><div className="overview-stat-icon stat-indigo"><CreditCard size={17} /></div><div><span>Ingreso digital</span><strong>{formatMoney(summary.digitalIncome, data.settings.currency)}</strong></div></article>
      <article className="overview-stat"><div className="overview-stat-icon stat-mint"><Banknote size={17} /></div><div><span>Ingreso en efectivo</span><strong>{formatMoney(summary.cashIncome, data.settings.currency)}</strong></div></article>
      <article className="overview-stat"><div className="overview-stat-icon stat-indigo"><ArrowDownLeft size={17} /></div><div><span>Ingresos + propinas</span><strong>{formatMoney(summary.gross + summary.tips, data.settings.currency)}</strong></div></article>
      <article className="overview-stat"><div className="overview-stat-icon stat-coral"><ArrowUpRight size={17} /></div><div><span>Gastos anotados</span><strong>{formatMoney(summary.expenses, data.settings.currency)}</strong></div></article>
    </section>

    {movementOpen && <MovementForm onClose={closeForm} onSave={save} settings={data.settings} initialType={initialType} initialPlatformId={initialPlatformId} initialMovement={editingMovement} />}
  </>;
}
