import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeft, Check, ChevronDown, Grip, Maximize2, Minimize2, Plus, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useFinance } from '../context/FinanceContext';
import { quickWindowRuntime } from '../lib/quickWindowAdapter';

export type QuickWindowMode = 'closed' | 'floating' | 'edge';

type DragKind = 'panel' | 'edge';
interface DragState {
  pointerId: number;
  kind: DragKind;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
}

function initialPosition() {
  if (typeof window === 'undefined') return { x: 16, y: 96 };
  return {
    x: Math.max(12, window.innerWidth - 338),
    y: Math.max(74, window.innerHeight - 252),
  };
}

function clampPosition(x: number, y: number) {
  const maxX = Math.max(12, window.innerWidth - 332);
  const maxY = Math.max(68, window.innerHeight - 180);
  return { x: Math.max(8, Math.min(maxX, x)), y: Math.max(58, Math.min(maxY, y)) };
}

export function QuickWindow({ mode, onModeChange }: { mode: QuickWindowMode; onModeChange: (mode: QuickWindowMode) => void }) {
  const { data, addMovement } = useFinance();
  const navigate = useNavigate();
  const [position, setPosition] = useState(initialPosition);
  const [collapsed, setCollapsed] = useState(false);
  const [platformId, setPlatformId] = useState(data.settings.platforms[0]?.id || 'particular');
  const [amount, setAmount] = useState('');
  const [feedback, setFeedback] = useState('');
  const drag = useRef<DragState | null>(null);
  const suppressEdgeClick = useRef(false);
  const edgeClickResetTimer = useRef<number | undefined>(undefined);
  const runtime = quickWindowRuntime();

  useEffect(() => {
    if (!data.settings.platforms.some((platform) => platform.id === platformId)) {
      setPlatformId(data.settings.platforms[0]?.id || 'particular');
    }
  }, [data.settings.platforms, platformId]);

  useEffect(() => {
    const onResize = () => setPosition((current) => clampPosition(current.x, current.y));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => () => {
    if (edgeClickResetTimer.current) window.clearTimeout(edgeClickResetTimer.current);
  }, []);

  const beginDrag = (kind: DragKind, event: ReactPointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      kind,
      startX: event.clientX,
      startY: event.clientY,
      originX: position.x,
      originY: position.y,
      moved: false,
    };
  };

  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - current.startX;
    const deltaY = event.clientY - current.startY;
    if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) current.moved = true;

    if (current.kind === 'edge') {
      if (deltaX < -34) {
        drag.current = null;
        setCollapsed(false);
        onModeChange('floating');
        return;
      }
      const maxY = Math.max(64, window.innerHeight - 92);
      setPosition((previous) => ({ ...previous, y: Math.max(58, Math.min(maxY, current.originY + deltaY)) }));
      return;
    }
    setPosition(clampPosition(current.originX + deltaX, current.originY + deltaY));
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (current.kind === 'edge' && !current.moved) {
      setCollapsed(false);
      onModeChange('floating');
    } else if (current.kind === 'edge') {
      suppressEdgeClick.current = true;
      if (edgeClickResetTimer.current) window.clearTimeout(edgeClickResetTimer.current);
      edgeClickResetTimer.current = window.setTimeout(() => { suppressEdgeClick.current = false; }, 450);
    }
    drag.current = null;
  };

  const saveQuickMovement = (event: FormEvent) => {
    event.preventDefault();
    const normalizedAmount = amount.trim().replace(',', '.');
    const numericAmount = Number(normalizedAmount);
    const validDecimal = /^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/.test(normalizedAmount);
    if (!validDecimal || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 99_999_999_999_999.99) {
      setFeedback('Ingresa un monto positivo con hasta dos decimales.');
      return;
    }
    const selectedPlatform = data.settings.platforms.find((platform) => platform.id === platformId);
    const movement = addMovement({
      type: 'income',
      amount: numericAmount,
      platformId: selectedPlatform?.id || 'particular',
      paymentMethod: 'cash',
      note: 'Registro rápido',
      createdAt: new Date().toISOString(),
    });
    const time = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' }).format(new Date(movement.createdAt));
    setAmount('');
    setFeedback(`Sumado a hoy · ${time}`);
    window.setTimeout(() => setFeedback(''), 3_000);
  };

  if (mode === 'closed') return null;

  if (mode === 'edge') {
    return <div className="quick-edge-tab" style={{ top: position.y }}>
      <button
        className="quick-edge-button"
        type="button"
        aria-label="Abrir Ventanilla Rápida; también puedes deslizar hacia adentro"
        title="Ventanilla Rápida · desliza hacia adentro"
        onPointerDown={(event) => beginDrag('edge', event)}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={() => { drag.current = null; }}
        onClick={() => {
          if (suppressEdgeClick.current) { suppressEdgeClick.current = false; return; }
          setCollapsed(false);
          onModeChange('floating');
        }}
      ><ArrowLeft size={15} /><Plus size={17} /><span className="sr-only">Ventanilla rápida</span></button>
    </div>;
  }

  return <section className={`quick-window${collapsed ? ' is-collapsed' : ''}`} style={{ left: position.x, top: position.y }} data-runtime={runtime} aria-label="Ventanilla rápida Nexochek">
    <header className="quick-window-header">
      <div className="quick-window-drag" onPointerDown={(event) => beginDrag('panel', event)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => { drag.current = null; }}>
        <Grip size={15} /><span><strong>Ventanilla rápida</strong><small>Registra y sigue en ruta</small></span>
      </div>
      <div className="quick-window-tools">
        <button className="quick-tool-button" type="button" aria-label={collapsed ? 'Expandir ventanilla' : 'Minimizar ventanilla'} title={collapsed ? 'Expandir' : 'Minimizar'} onClick={() => setCollapsed((value) => !value)}>{collapsed ? <Plus size={15} /> : <Minimize2 size={14} />}</button>
        <button className="quick-tool-button" type="button" aria-label="Ocultar en el borde" title="Ocultar en el borde" onClick={() => onModeChange('edge')}><ChevronDown size={15} /></button>
        <button className="quick-tool-button" type="button" aria-label="Volver al panel completo" title="Panel completo" onClick={() => { onModeChange('closed'); navigate('/app'); }}><Maximize2 size={14} /></button>
      </div>
    </header>
    {!collapsed && <form className="quick-window-form" onSubmit={saveQuickMovement}>
      <label className="quick-platform-select"><span className="sr-only">Empresa, plataforma o servicio</span><Zap size={15} /><select value={platformId} onChange={(event) => setPlatformId(event.target.value)} aria-label="Empresa, plataforma o servicio">
        {data.settings.platforms.length ? data.settings.platforms.map((platform) => <option key={platform.id} value={platform.id}>{platform.name}</option>) : <option value="particular">Particular</option>}
      </select><ChevronDown size={14} /></label>
      <div className="quick-capture-row">
        <label className="quick-amount-wrap"><span className="sr-only">Monto del servicio</span><span className="quick-currency">{data.settings.currency}</span><input type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="0,00" value={amount} onChange={(event) => { setAmount(event.target.value); setFeedback(''); }} aria-label="Monto del servicio" /></label>
        <button className="quick-add-button" type="submit" aria-label="Confirmar y sumar ingreso"><Plus size={22} /></button>
      </div>
      <div className="quick-window-foot"><span>{feedback || 'Se registra con la hora actual'}</span><Check size={13} /></div>
    </form>}
  </section>;
}
