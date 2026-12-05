import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowRight, Bot, Check, ChevronRight, HelpCircle, MessageCircle, Send, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBackDismissal, useBackNavigation } from '../context/BackButtonContext';

type Answer = { title: string; body: string; action?: string; href?: string };
type HelpPosition = { x: number; y: number };
type HelpPointerState = {
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
  cancelled: boolean;
};

const HELP_POSITION_PREFIX = 'nexochek.help-position.v1.';
const questions: Answer[] = [
  { title: '¿Cómo se calcula mi ganancia libre?', body: 'Sumamos tus cobros y propinas, y restamos los gastos, las comisiones de tus plataformas y el costo por kilómetro que configures. Así ves cuánto te queda de verdad.', action: 'Ver mis estadísticas', href: '/app/data' },
  { title: '¿Cómo registro una propina?', body: 'Pulsa “Registrar movimiento”, elige Ingreso y escribe la propina en su campo. Se suma a tu ingreso, pero se mantiene separada para que siempre sepas cuánto recibiste.', action: 'Ir a Hoy', href: '/app' },
  { title: '¿Cómo cambio la moneda o la tasa?', body: 'Abre Ajustes → Región y moneda. Elige tu país y edita la tasa de referencia por USD. La tasa manual queda guardada en este dispositivo y se aplica a tu vista de referencia.', action: 'Abrir Ajustes', href: '/app/settings' },
  { title: '¿Cómo agrego mi plataforma?', body: 'Ve a Ajustes → Canales de trabajo. Puedes ponerle nombre, color, insignia y comisión. Tus movimientos conservarán la comisión aplicada al registrarlos.', action: 'Configurar canales', href: '/app/settings' },
  { title: '¿Mis datos están respaldados?', body: 'En modo de prueba los datos se guardan en este dispositivo. En una cuenta conectada a Supabase, se sincronizan de forma privada. También puedes descargar un respaldo JSON desde Ajustes.', action: 'Ver opciones de respaldo', href: '/app/settings' },
];

function positionKey(userId?: string) {
  return `${HELP_POSITION_PREFIX}${userId || 'anonymous'}`;
}

function readHelpPosition(key: string): HelpPosition | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || 'null');
    if (!parsed || typeof parsed !== 'object') return null;
    const position = parsed as Partial<HelpPosition>;
    if (typeof position.x !== 'number' || typeof position.y !== 'number' || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
    return { x: Math.min(1, Math.max(0, position.x)), y: Math.min(1, Math.max(0, position.y)) };
  } catch {
    return null;
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function HelpAssistant() {
  const { user } = useAuth();
  const { hasBackDismissals } = useBackNavigation();
  const navigate = useNavigate();
  const storageKey = positionKey(user?.id);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [selected, setSelected] = useState<Answer | null>(null);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState<HelpPosition | null>(() => readHelpPosition(positionKey(user?.id)));
  const [isDragging, setIsDragging] = useState(false);
  const positionRef = useRef<HelpPosition | null>(position);
  const [launcherMetrics, setLauncherMetrics] = useState({ width: 0, height: 0, left: 0, top: 0 });
  const [viewport, setViewport] = useState(() => typeof window === 'undefined'
    ? { width: 1024, height: 768 }
    : { width: window.innerWidth, height: window.innerHeight });
  const launcherRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HelpPointerState | null>(null);
  const longPressTimerRef = useRef<number | undefined>();
  const clickSuppressedRef = useRef(false);
  const suggestions = query.trim()
    ? questions.filter((item) => `${item.title} ${item.body}`.toLowerCase().includes(query.toLowerCase())).slice(0, 3)
    : questions.slice(0, 4);

  useBackDismissal(open, () => setOpen(false), 30);

  useEffect(() => {
    const next = readHelpPosition(storageKey);
    positionRef.current = next;
    setPosition(next);
  }, [storageKey]);

  useEffect(() => {
    const updateViewport = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  useEffect(() => {
    const launcher = launcherRef.current;
    if (!launcher) return;
    const measure = () => {
      const rect = launcher.getBoundingClientRect();
      setLauncherMetrics({ width: rect.width, height: rect.height, left: rect.left, top: rect.top });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(launcher);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [collapsed, open]);

  useEffect(() => () => {
    if (longPressTimerRef.current !== undefined) window.clearTimeout(longPressTimerRef.current);
  }, []);

  const useAction = (answer: Answer) => {
    if (answer.href) navigate(answer.href, { replace: hasBackDismissals });
    setOpen(false);
    setSelected(null);
  };

  const launcherWidth = launcherMetrics.width || (collapsed ? 26 : 100);
  const launcherHeight = launcherMetrics.height || (collapsed ? 26 : 45);
  const maxLeft = Math.max(8, viewport.width - launcherWidth - 8);
  const maxTop = Math.max(8, viewport.height - launcherHeight - 8);
  const defaultRight = viewport.width <= 760 ? 15 : 25;
  const defaultBottom = viewport.width <= 760 ? 70 : 22;
  const defaultLeft = Math.max(8, viewport.width - launcherWidth - defaultRight);
  const defaultTop = Math.max(8, viewport.height - launcherHeight - defaultBottom);
  const launcherLeft = position ? 8 + position.x * (maxLeft - 8) : launcherMetrics.width ? launcherMetrics.left : defaultLeft;
  const launcherTop = position ? 8 + position.y * (maxTop - 8) : launcherMetrics.height ? launcherMetrics.top : defaultTop;
  const launcherStyle = position ? { left: `${launcherLeft}px`, top: `${launcherTop}px`, right: 'auto', bottom: 'auto' } : undefined;

  let panelStyle: CSSProperties | undefined;
  if (position) {
    const panelWidth = Math.min(350, Math.max(240, viewport.width - 16));
    const panelHeight = panelRef.current?.offsetHeight || (viewport.width <= 760 ? Math.min(425, viewport.height - 150) : 446);
    const left = clamp(launcherLeft + launcherWidth - panelWidth, 8, Math.max(8, viewport.width - panelWidth - 8));
    const maxPanelTop = Math.max(8, viewport.height - panelHeight - (viewport.width <= 760 ? 120 : 8));
    const aboveTop = launcherTop - panelHeight - 12;
    const top = aboveTop >= 8 ? aboveTop : clamp(launcherTop + launcherHeight + 12, 8, maxPanelTop);
    panelStyle = { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' };
  }

  const startDragGesture = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const launcher = launcherRef.current;
    if (!launcher) return;
    const state: HelpPointerState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      cancelled: false,
    };
    pointerRef.current = state;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional in older browsers. */ }
    longPressTimerRef.current = window.setTimeout(() => {
      if (pointerRef.current !== state || state.cancelled) return;
      state.dragging = true;
      clickSuppressedRef.current = true;
      setIsDragging(true);
      setOpen(false);
      setSelected(null);
    }, 480);
  };

  const moveDragGesture = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = pointerRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
    if (!state.dragging) {
      if (distance >= 9) {
        state.cancelled = true;
        if (longPressTimerRef.current !== undefined) window.clearTimeout(longPressTimerRef.current);
      }
      return;
    }

    event.preventDefault();
    const launcher = launcherRef.current;
    const width = launcher?.offsetWidth || launcherWidth;
    const height = launcher?.offsetHeight || launcherHeight;
    const availableX = Math.max(0, viewport.width - width - 16);
    const availableY = Math.max(0, viewport.height - height - 16);
    const left = clamp(event.clientX - width / 2, 8, Math.max(8, viewport.width - width - 8));
    const top = clamp(event.clientY - height / 2, 8, Math.max(8, viewport.height - height - 8));
    const next = {
      x: availableX ? (left - 8) / availableX : 0,
      y: availableY ? (top - 8) / availableY : 0,
    };
    positionRef.current = next;
    setPosition(next);
    setLauncherMetrics((current) => ({ ...current, width, height }));
  };

  const finishDragGesture = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = pointerRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    pointerRef.current = null;
    if (longPressTimerRef.current !== undefined) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = undefined;
    }

    if (state.dragging) {
      setIsDragging(false);
      const finalPosition = positionRef.current;
      if (finalPosition) {
        try { localStorage.setItem(storageKey, JSON.stringify(finalPosition)); }
        catch { /* The tab remains movable until this session ends. */ }
      }
      clickSuppressedRef.current = true;
      window.setTimeout(() => { clickSuppressedRef.current = false; }, 0);
    } else if (state.cancelled) {
      clickSuppressedRef.current = true;
      window.setTimeout(() => { clickSuppressedRef.current = false; }, 0);
    }

    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* The pointer may already have been released. */ }
  };

  const cancelDragGesture = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (pointerRef.current?.pointerId !== event.pointerId) return;
    pointerRef.current = null;
    setIsDragging(false);
    if (longPressTimerRef.current !== undefined) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = undefined;
    }
  };

  const handleLauncherClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (clickSuppressedRef.current) {
      clickSuppressedRef.current = false;
      event.preventDefault();
      return;
    }
    setOpen((value) => !value);
    setSelected(null);
  };

  return <>
    {open && !collapsed && <div className="help-panel protected-copy" ref={panelRef} style={panelStyle} role="dialog" aria-label="Centro de ayuda">
      <div className="help-panel-header">
        <div className="help-avatar"><Bot size={18} /></div>
        <div><strong>Te acompaño</strong><span>Ayuda Nexochek · siempre aquí</span></div>
        <button className="icon-button help-panel-minimize" type="button" aria-label="Contraer ayuda a una marca" title="Contraer ayuda" onClick={() => { setOpen(false); setCollapsed(true); }}><Check size={15} /></button>
        <button className="icon-button" type="button" aria-label="Cerrar ayuda" onClick={() => setOpen(false)}><X size={17} /></button>
      </div>
      <div className="help-thread">
        <div className="assistant-message"><span className="assistant-dot"><Bot size={13} /></span><p>¡Hola! 👋 Soy tu guía de Nexochek. ¿Qué necesitas resolver hoy?</p></div>
        {selected && <div className="answer-card"><strong>{selected.title}</strong><p>{selected.body}</p>{selected.action && <button className="inline-link" onClick={() => useAction(selected)}>{selected.action} <ArrowRight size={14} /></button>}</div>}
        <div className="help-questions-label"><HelpCircle size={13} /> PREGUNTAS FRECUENTES</div>
        <div className="help-question-list">
          {suggestions.length ? suggestions.map((item) => <button key={item.title} className="help-question" onClick={() => { setSelected(item); setQuery(''); }}>{item.title}<ChevronRight size={14} /></button>) : <p className="no-results">No encontré esa respuesta. Prueba “tasa”, “propina” o “comisión”.</p>}
        </div>
      </div>
      <form className="help-input" onSubmit={(event) => { event.preventDefault(); const match = questions.find((item) => `${item.title} ${item.body}`.toLowerCase().includes(query.toLowerCase())); if (match) setSelected(match); }}>
        <input aria-label="Escribe tu pregunta" placeholder="Escribe una pregunta…" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button aria-label="Enviar pregunta" type="submit"><Send size={16} /></button>
      </form>
    </div>}
    <div className={`help-launcher${collapsed ? ' is-collapsed' : ''}${isDragging ? ' is-dragging' : ''}`} ref={launcherRef} style={launcherStyle}>
      {collapsed
        ? <button className="help-collapsed-mark" type="button" aria-label="Expandir la pestaña de ayuda" title="Expandir ayuda" onClick={() => setCollapsed(false)}><Check size={14} /></button>
        : <>
          <button className="help-minimize-button" type="button" aria-label="Contraer la ayuda a una marca" title="Contraer ayuda" onClick={() => { setOpen(false); setCollapsed(true); }}><Check size={13} /></button>
          <button
            className={`help-fab${open ? ' active' : ''}${isDragging ? ' is-dragging' : ''}`}
            type="button"
            aria-label={open ? 'Cerrar ayuda' : 'Abrir ayuda'}
            aria-expanded={open}
            onPointerDown={startDragGesture}
            onPointerMove={moveDragGesture}
            onPointerUp={finishDragGesture}
            onPointerCancel={cancelDragGesture}
            onLostPointerCapture={cancelDragGesture}
            onClick={handleLauncherClick}
          >
            {open ? <X size={20} /> : <><MessageCircle size={20} /><span className="help-fab-label">¿Necesitas ayuda?</span></>}
          </button>
        </>}
    </div>
  </>;
}
