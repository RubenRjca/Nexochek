import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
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

function nextDifferentPhrase(currentIndex: number, phrases: string[]) {
  if (phrases.length < 2) return currentIndex;
  for (let offset = 1; offset < phrases.length; offset += 1) {
    const candidate = (currentIndex + offset) % phrases.length;
    if (phrases[candidate] !== phrases[currentIndex]) return candidate;
  }
  return currentIndex;
}

function dateIndex(dateKey: string, phrases: string[], previousIndex: number | null) {
  let hash = 2_166_136_261;
  for (let index = 0; index < dateKey.length; index += 1) {
    hash ^= dateKey.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  let index = (hash >>> 0) % phrases.length;
  if (phrases.length > 1 && previousIndex !== null && (index === previousIndex || phrases[index] === phrases[previousIndex])) {
    index = nextDifferentPhrase(previousIndex, phrases);
  }
  return index;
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

export function DailyPhraseCard({ enabled }: { enabled: boolean }) {
  const { user } = useAuth();
  const { movementRegistrationPulse } = useFinance();
  const today = useCurrentDate();
  const todayKey = localDateKey(today);
  const ownerKey = user?.id || 'anonymous';
  const cursorStorageKey = `nexochek.daily-phrase-cursor.v1.${ownerKey}`;
  const [phrases, setPhrases] = useState<string[]>([]);
  const [assetStatus, setAssetStatus] = useState<PhraseAssetStatus>('idle');
  const [cursor, setCursor] = useState<PhraseCursor | null>(null);
  const [loadedCursorKey, setLoadedCursorKey] = useState('');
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
    if (!enabled) pendingRotations.current = 0;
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
    setCursor({ dateKey: todayKey, index: dateIndex(todayKey, phrases, previous?.index ?? null) });
    setLoadedCursorKey(cursorStorageKey);
  }, [assetStatus, cursorStorageKey, enabled, phrases, todayKey]);

  useEffect(() => {
    if (!enabled || assetStatus !== 'ready' || !cursor || !phrases.length || loadedCursorKey !== cursorStorageKey) return;
    try { localStorage.setItem(cursorStorageKey, JSON.stringify(cursor)); }
    catch { /* The current phrase remains available for this session. */ }
  }, [assetStatus, cursor, cursorStorageKey, enabled, loadedCursorKey, phrases.length]);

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

  if (!enabled) return null;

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

  return <div className="sidebar-tip sidebar-daily-phrase" role="region" aria-label="Frase del día">
    <div className="tip-icon" aria-hidden="true"><Sparkles size={17} /></div>
    <strong>Frase del día</strong>
    <p aria-live="polite">{phrase || message}</p>
  </div>;
}
