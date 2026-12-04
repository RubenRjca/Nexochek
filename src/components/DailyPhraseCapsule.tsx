import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { GripVertical, Maximize2, Minus, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { useCurrentDate } from '../hooks/useCurrentDate';
import { localDateKey } from '../lib/format';
import phraseAsset from '../data/frases-nexochek.json';

const PHRASE_COUNT = 150;

type PhraseAssetStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'invalid' | 'count-mismatch';

interface PhraseCursor {
  dateKey: string;
  index: number;
}

interface PhraseDragState {
  pointerId: number;
  startY: number;
  originTop: number;
  moved: boolean;
}

function phraseFromItem(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  for (const key of ['frase', 'texto', 'phrase', 'text', 'quote', 'mensaje']) {
    if (typeof record[key] === 'string' && record[key].trim()) return record[key].trim();
  }
  return undefined;
}

function extractPhrases(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(phraseFromItem).filter((phrase): phrase is string => Boolean(phrase));
  if (!value || typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  for (const key of ['frases', 'phrases', 'quotes', 'items', 'data', 'frasesNexochek']) {
    if (Array.isArray(record[key])) return extractPhrases(record[key]);
  }
  return [];
}

function readPhraseCursor(storageKey: string, phraseCount: number): PhraseCursor | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!value || typeof value !== 'object') return null;
    const cursor = value as Partial<PhraseCursor>;
    if (typeof cursor.dateKey !== 'string' || !Number.isInteger(cursor.index) || (cursor.index ?? -1) < 0 || (cursor.index ?? phraseCount) >= phraseCount) return null;
    return { dateKey: cursor.dateKey, index: cursor.index as number };
  } catch {
    return null;
  }
}

function dateIndex(dateKey: string, phrases: string[], previousIndex: number | null) {
  const phraseCount = phrases.length;
  let hash = 2_166_136_261;
  for (let index = 0; index < dateKey.length; index += 1) {
    hash ^= dateKey.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  let index = (hash >>> 0) % phraseCount;
  if (phraseCount > 1 && previousIndex !== null && (index === previousIndex || phrases[index] === phrases[previousIndex])) {
    index = nextDifferentPhrase(previousIndex, phrases);
  }
  return index;
}

function nextDifferentPhrase(currentIndex: number, phrases: string[]) {
  if (phrases.length < 2) return currentIndex;
  for (let offset = 1; offset < phrases.length; offset += 1) {
    const candidate = (currentIndex + offset) % phrases.length;
    if (phrases[candidate] !== phrases[currentIndex]) return candidate;
  }
  return currentIndex;
}

function clampCapsuleTop(top: number, capsuleHeight = 210) {
  if (typeof window === 'undefined') return top;
  const viewportHeight = Math.max(1, window.visualViewport?.height || window.innerHeight);
  const maximum = Math.max(58, viewportHeight - Math.min(capsuleHeight, viewportHeight - 70) - 12);
  return Math.max(58, Math.min(maximum, top));
}

function defaultCapsuleTop() {
  if (typeof window === 'undefined') return 150;
  return clampCapsuleTop(Math.round((window.visualViewport?.height || window.innerHeight) * 0.44));
}

function cursorForDate(cursor: PhraseCursor, dateKey: string, phrases: string[]): PhraseCursor {
  if (cursor.dateKey === dateKey) return cursor;
  return { dateKey, index: dateIndex(dateKey, phrases, cursor.index) };
}

function rotateCursor(cursor: PhraseCursor, dateKey: string, phrases: string[], rotations: number): PhraseCursor {
  let next = cursorForDate(cursor, dateKey, phrases);
  for (let count = 0; count < rotations; count += 1) {
    next = { dateKey, index: nextDifferentPhrase(next.index, phrases) };
  }
  return next;
}

export function DailyPhraseCapsule({ enabled }: { enabled: boolean }) {
  const { user } = useAuth();
  const { movementRegistrationPulse } = useFinance();
  const today = useCurrentDate();
  const todayKey = localDateKey(today);
  const ownerKey = user?.id || 'anonymous';
  const cursorStorageKey = `nexochek.daily-phrase-cursor.v1.${ownerKey}`;
  const positionStorageKey = `nexochek.daily-phrase-position.v1.${ownerKey}`;
  const [phrases, setPhrases] = useState<string[]>([]);
  const [assetStatus, setAssetStatus] = useState<PhraseAssetStatus>('idle');
  const [cursor, setCursor] = useState<PhraseCursor | null>(null);
  const [loadedCursorKey, setLoadedCursorKey] = useState('');
  const [top, setTop] = useState<number | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [closed, setClosed] = useState(false);
  const capsuleRef = useRef<HTMLElement>(null);
  const drag = useRef<PhraseDragState | null>(null);
  const pendingRotations = useRef(0);
  const lastRegistrationPulse = useRef(movementRegistrationPulse);

  useEffect(() => {
    if (!enabled) {
      setAssetStatus('idle');
      setPhrases([]);
      setCursor(null);
      return;
    }

    const extracted = extractPhrases(phraseAsset);
    if (!extracted.length) {
      setPhrases([]);
      setAssetStatus('invalid');
      return;
    }
    if (extracted.length !== PHRASE_COUNT) {
      setPhrases([]);
      setAssetStatus('count-mismatch');
      return;
    }
    setPhrases(extracted);
    setAssetStatus('ready');
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setClosed(false);
      setMinimized(false);
      pendingRotations.current = 0;
      return;
    }
    setClosed(false);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) lastRegistrationPulse.current = movementRegistrationPulse;
  }, [enabled, movementRegistrationPulse]);

  useEffect(() => {
    if (!enabled || assetStatus !== 'ready' || !phrases.length) return;
    const previous = readPhraseCursor(cursorStorageKey, phrases.length);
    if (previous?.dateKey === todayKey) {
      setCursor(previous);
      setLoadedCursorKey(cursorStorageKey);
      return;
    }
    setCursor({
      dateKey: todayKey,
      index: dateIndex(todayKey, phrases, previous?.index ?? null),
    });
    setLoadedCursorKey(cursorStorageKey);
  }, [assetStatus, cursorStorageKey, enabled, phrases, todayKey]);

  useEffect(() => {
    if (!enabled || assetStatus !== 'ready' || !cursor || !phrases.length || loadedCursorKey !== cursorStorageKey) return;
    try { localStorage.setItem(cursorStorageKey, JSON.stringify(cursor)); }
    catch { /* The current phrase remains available for this session. */ }
  }, [assetStatus, cursor, cursorStorageKey, enabled, loadedCursorKey, phrases.length]);

  useEffect(() => {
    let savedTop: number | undefined;
    try {
      const saved = Number(localStorage.getItem(positionStorageKey));
      if (Number.isFinite(saved) && saved > 0) savedTop = saved;
    } catch { /* Use the default edge position. */ }
    setTop(clampCapsuleTop(savedTop ?? defaultCapsuleTop(), capsuleRef.current?.offsetHeight || 210));
  }, [positionStorageKey]);

  useEffect(() => {
    if (top === null) return;
    try { localStorage.setItem(positionStorageKey, String(top)); }
    catch { /* Position is still draggable until the page closes. */ }
  }, [positionStorageKey, top]);

  useEffect(() => {
    const resize = () => setTop((current) => current === null ? null : clampCapsuleTop(current, capsuleRef.current?.offsetHeight || 210));
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
    };
  }, []);

  useEffect(() => {
    const difference = movementRegistrationPulse - lastRegistrationPulse.current;
    lastRegistrationPulse.current = movementRegistrationPulse;
    if (!enabled || difference <= 0) return;
    if (assetStatus !== 'ready' || !cursor || !phrases.length) {
      pendingRotations.current += difference;
      return;
    }
    setCursor((current) => current ? rotateCursor(current, todayKey, phrases, difference) : current);
  }, [assetStatus, cursor, enabled, movementRegistrationPulse, phrases, todayKey]);

  useEffect(() => {
    if (!enabled || assetStatus !== 'ready' || !cursor || !phrases.length || !pendingRotations.current) return;
    const rotations = pendingRotations.current;
    pendingRotations.current = 0;
    setCursor((current) => current ? rotateCursor(current, todayKey, phrases, rotations) : current);
  }, [assetStatus, cursor, enabled, phrases, todayKey]);

  useEffect(() => () => { drag.current = null; }, []);

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      originTop: top ?? defaultCapsuleTop(),
      moved: false,
    };
  };

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const delta = event.clientY - active.startY;
    if (Math.abs(delta) > 4) active.moved = true;
    if (active.moved) {
      event.preventDefault();
      setTop(clampCapsuleTop(active.originTop + delta, capsuleRef.current?.offsetHeight || 210));
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
  };

  const moveWithKeyboard = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? -18 : 18;
    setTop((current) => clampCapsuleTop((current ?? defaultCapsuleTop()) + delta, capsuleRef.current?.offsetHeight || 210));
  };

  if (!enabled) return null;
  const currentTop = top ?? defaultCapsuleTop();
  const phrase = cursor ? phrases[cursor.index] : undefined;
  const message = assetStatus === 'loading'
    ? 'Cargando las frases de hoy…'
    : assetStatus === 'missing'
      ? 'No se encontró el archivo original frases-nexochek.json.'
      : assetStatus === 'invalid'
        ? 'El archivo de frases no contiene una lista válida.'
        : assetStatus === 'count-mismatch'
          ? `El archivo original debe contener ${PHRASE_COUNT} frases.`
          : phrase || 'Preparando tu frase de hoy…';

  if (closed) return <button className="daily-phrase-reopen" style={{ top: currentTop }} type="button" title="Mostrar frase diaria" aria-label="Mostrar frase diaria" onClick={() => setClosed(false)}><Sparkles size={17} /></button>;

  return <aside
    ref={capsuleRef}
    className={`daily-phrase-capsule${minimized ? ' is-minimized' : ''}`}
    style={{ top: currentTop }}
    aria-label="Cápsula de frase diaria"
  >
    <header className="daily-phrase-header">
      <button
        className="daily-phrase-drag-handle"
        type="button"
        title="Arrastra verticalmente junto al borde o usa las flechas"
        aria-label="Mover verticalmente la cápsula de frases"
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={finishDrag}
        onKeyDown={moveWithKeyboard}
      ><GripVertical size={16} /><span><Sparkles size={13} />Frase del día</span></button>
      <div className="daily-phrase-actions">
        <button type="button" aria-label={minimized ? 'Expandir frase diaria' : 'Minimizar frase diaria'} title={minimized ? 'Expandir' : 'Minimizar'} onClick={() => setMinimized((value) => !value)}>{minimized ? <Maximize2 size={15} /> : <Minus size={16} />}</button>
        <button type="button" aria-label="Cerrar frase diaria" title="Cerrar" onClick={() => setClosed(true)}><X size={16} /></button>
      </div>
    </header>
    {!minimized && <div className="daily-phrase-content">
      <p className={phrase ? '' : 'is-placeholder'} role="status" aria-live="polite">{message}</p>
      {assetStatus === 'ready' && phrase && <small>{new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' }).format(today)}</small>}
    </div>}
  </aside>;
}
