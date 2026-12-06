import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, ChevronDown, Maximize2, Minus, Plus, WalletCards } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useFinance } from '../context/FinanceContext';
import { useBackNavigation } from '../context/BackButtonContext';
import { COUNTRIES } from '../data/defaults';
import { formatMoney, isSameDay, sumMovements } from '../lib/format';
import { quickWindowRuntime } from '../lib/quickWindowAdapter';
import { paymentOptions } from '../lib/paymentMethods';
import type { MovementType, PaymentMethod } from '../types';

export type QuickWindowMode = 'closed' | 'floating' | 'edge';

interface EdgeDragState {
  pointerId: number;
  startY: number;
  originY: number;
  moved: boolean;
}

function availableViewportHeight() {
  if (typeof window === 'undefined') return 800;
  return Math.max(1, window.visualViewport?.height || window.innerHeight);
}

function clampEdgePosition(top: number) {
  const maximum = Math.max(58, availableViewportHeight() - 92);
  return Math.max(58, Math.min(maximum, top));
}

function initialEdgePosition() {
  return clampEdgePosition(Math.max(64, availableViewportHeight() * 0.42));
}

function quickCountryColor(country: 'VE' | 'CO' | 'PE') {
  if (country === 'CO') return '#e1a11a';
  if (country === 'PE') return '#d64e62';
  return '#e9ae32';
}

export function QuickWindow({ mode, onModeChange }: { mode: QuickWindowMode; onModeChange: (mode: QuickWindowMode) => void }) {
  const { data, addMovement } = useFinance();
  const { hasBackDismissals } = useBackNavigation();
  const location = useLocation();
  const navigate = useNavigate();
  const [edgeTop, setEdgeTop] = useState(initialEdgePosition);
  const [platformId, setPlatformId] = useState(data.settings.platforms[0]?.id || 'particular');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [movementType, setMovementType] = useState<MovementType>('income');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error'>('success');
  const edgeDrag = useRef<EdgeDragState | null>(null);
  const suppressEdgeClick = useRef(false);
  const edgeClickResetTimer = useRef<number | undefined>(undefined);
  const feedbackTimer = useRef<number | undefined>(undefined);
  const runtime = quickWindowRuntime();
  const countryInfo = COUNTRIES[data.settings.country];
  const selectedPlatform = data.settings.platforms.find((platform) => platform.id === platformId);
  const todayNet = useMemo(() => {
    const now = new Date();
    const todaysMovements = data.movements.filter((movement) => isSameDay(movement.createdAt, now));
    return sumMovements(todaysMovements, data.settings).net;
  }, [data.movements, data.settings]);

  useEffect(() => {
    if (!data.settings.platforms.some((platform) => platform.id === platformId)) {
      setPlatformId(data.settings.platforms[0]?.id || 'particular');
    }
  }, [data.settings.platforms, platformId]);

  useEffect(() => {
    if (!paymentOptions(data.settings.country).some((option) => option.id === paymentMethod)) setPaymentMethod('cash');
  }, [data.settings.country, paymentMethod]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const onResize = () => setEdgeTop((current) => clampEdgePosition(current));
    window.addEventListener('resize', onResize);
    viewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      viewport?.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => () => {
    if (edgeClickResetTimer.current) window.clearTimeout(edgeClickResetTimer.current);
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
  }, []);

  const showFeedback = (message: string, tone: 'success' | 'error') => {
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    setFeedback(message);
    setFeedbackTone(tone);
    feedbackTimer.current = window.setTimeout(() => {
      setFeedback('');
      feedbackTimer.current = undefined;
    }, tone === 'success' ? 1900 : 3000);
  };

  const clearFeedback = () => {
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current = undefined;
    setFeedback('');
  };

  const beginEdgeDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    edgeDrag.current = { pointerId: event.pointerId, startY: event.clientY, originY: edgeTop, moved: false };
  };

  const moveEdgeDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = edgeDrag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const deltaY = event.clientY - current.startY;
    if (Math.abs(deltaY) > 5) current.moved = true;
    setEdgeTop(clampEdgePosition(current.originY + deltaY));
  };

  const endEdgeDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = edgeDrag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (!current.moved) onModeChange('floating');
    else {
      suppressEdgeClick.current = true;
      if (edgeClickResetTimer.current) window.clearTimeout(edgeClickResetTimer.current);
      edgeClickResetTimer.current = window.setTimeout(() => { suppressEdgeClick.current = false; }, 450);
    }
    edgeDrag.current = null;
  };

  const saveQuickMovement = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedAmount = amount.trim().replace(',', '.');
    const numericAmount = Number(normalizedAmount);
    const validDecimal = /^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/.test(normalizedAmount);
    if (!validDecimal || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 99_999_999_999_999.99) {
      showFeedback('Ingresa un monto válido.', 'error');
      return;
    }

    const movement = addMovement({
      type: movementType,
      amount: numericAmount,
      platformId: selectedPlatform?.id || 'particular',
      paymentMethod,
      note: description.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    const time = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' }).format(new Date(movement.createdAt));
    setAmount('');
    setDescription('');
    setDescriptionOpen(false);
    showFeedback(`${movementType === 'income' ? 'Ingreso' : 'Gasto'} guardado · ${time}`, 'success');
  };

  if (mode === 'closed') return null;

  if (mode === 'edge') {
    return <div className="quick-edge-tab" style={{ top: edgeTop }}>
      <button
        className="quick-edge-button"
        type="button"
        aria-label="Abrir Ventanilla Rápida; también puedes deslizar hacia adentro"
        title="Ventanilla Rápida · desliza hacia adentro"
        onPointerDown={beginEdgeDrag}
        onPointerMove={moveEdgeDrag}
        onPointerUp={endEdgeDrag}
        onPointerCancel={() => { edgeDrag.current = null; }}
        onClick={() => {
          if (suppressEdgeClick.current) { suppressEdgeClick.current = false; return; }
          onModeChange('floating');
        }}
      ><Plus size={19} /><span className="sr-only">Ventanilla rápida</span></button>
    </div>;
  }

  return <section className="quick-window is-fullscreen" data-runtime={runtime} data-country={data.settings.country} aria-label="Ventanilla rápida NexoCheck">
    <header className="quick-capture-header">
      <div className="quick-net-summary" aria-live="polite">
        <span className="quick-net-label"><i style={{ backgroundColor: quickCountryColor(data.settings.country) }} />TOTAL NETO DEL DÍA <span>{countryInfo.flag} {data.settings.currency}</span></span>
        <strong>{formatMoney(todayNet, data.settings.currency)}</strong>
      </div>
      <button className="quick-expand-button" type="button" aria-label="Expandir a la vista completa" title="Volver a la vista completa" onClick={() => { onModeChange('closed'); if (location.pathname !== '/app') navigate('/app', { replace: hasBackDismissals }); }}>
        <Maximize2 size={18} /><span>Vista completa</span>
      </button>
    </header>

    <form className="quick-capture-form" onSubmit={saveQuickMovement}>
      <div className="quick-compact-row quick-compact-row--choices">
        <div className="quick-type-switch" role="group" aria-label="Tipo de movimiento">
          <button className={movementType === 'income' ? 'active is-income' : ''} type="button" aria-label="Ingreso" aria-pressed={movementType === 'income'} title="Ingreso" onClick={() => setMovementType('income')}><Plus size={13} /><span>Ingreso</span></button>
          <button className={movementType === 'expense' ? 'active is-expense' : ''} type="button" aria-label="Gasto" aria-pressed={movementType === 'expense'} title="Gasto" onClick={() => setMovementType('expense')}><Minus size={13} /><span>Gasto</span></button>
        </div>

        <label className="quick-compact-select quick-company-select">
          <span className="sr-only">Empresa o servicio</span>
          <span className="quick-company-mark" style={{ backgroundColor: selectedPlatform?.color || quickCountryColor(data.settings.country) }}>{selectedPlatform?.logoData ? <img src={selectedPlatform.logoData} alt="" draggable={false} /> : selectedPlatform?.badge || '•'}</span>
          <span className="quick-company-flag" aria-hidden="true">{countryInfo.flag}</span>
          <select value={platformId} onChange={(event) => setPlatformId(event.target.value)} aria-label={`Empresa o servicio · ${countryInfo.label}`}>
            {data.settings.platforms.length ? data.settings.platforms.map((platform) => <option key={platform.id} value={platform.id}>{platform.name}</option>) : <option value="particular">Particular</option>}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>

        <label className="quick-compact-select quick-local-payment-select">
          <span className="sr-only">Método de pago local</span>
          <WalletCards size={15} aria-hidden="true" />
          <select aria-label="Método de pago local" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>
            {paymentOptions(data.settings.country).map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
      </div>

      <div className="quick-compact-row quick-compact-row--amount">
        <label className="quick-amount-wrap">
          <span className="sr-only">Monto del movimiento</span>
          <span className="quick-currency">{data.settings.currency}</span>
          <input
            type="text"
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            placeholder="0,00"
            value={amount}
            onChange={(event) => { setAmount(event.target.value); clearFeedback(); }}
            aria-label="Monto del movimiento"
          />
        </label>
        <button className={`quick-save-button${movementType === 'expense' ? ' is-expense' : ''}`} type="submit" aria-label={`Guardar ${movementType === 'income' ? 'ingreso' : 'gasto'}`} title="Guardar movimiento">
          <Check size={23} />
        </button>
      </div>

      <div className="quick-description-block">
        <button className="quick-description-toggle" type="button" aria-expanded={descriptionOpen} onClick={() => setDescriptionOpen((open) => !open)}>
          <ChevronDown size={14} className={descriptionOpen ? 'is-open' : ''} />
          {descriptionOpen ? 'Ocultar descripción' : 'Añadir descripción opcional'}
        </button>
        {descriptionOpen && <label className="quick-description-field"><span className="sr-only">Descripción del movimiento</span><input type="text" maxLength={120} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Descripción breve…" aria-label="Descripción del movimiento" /></label>}
      </div>

      <div className={`quick-feedback${feedback ? ` is-visible ${feedbackTone}` : ''}`} role="status" aria-live="polite">
        {feedback ? <><Check size={14} /><span>{feedback}</span></> : <span className="quick-feedback-hint">Registro rápido · la hora y el total se actualizan al guardar</span>}
      </div>
    </form>
  </section>;
}
