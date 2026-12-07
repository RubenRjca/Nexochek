import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownLeft, ArrowUpRight, Bike, Check, ChevronDown, CircleHelp, Clock3, Mic, MicOff, Package, Plus, SquarePen, X } from 'lucide-react';
import { useMobileKeypad } from '../hooks/useMobileKeypad';
import { formatMoney } from '../lib/format';
import { parseQuickVoiceEntry } from '../lib/quickEntryVoice';
import { paymentMethodLabel, paymentOptions } from '../lib/paymentMethods';
import type { Movement, PaymentMethod, UserSettings } from '../types';
import type { FinanceSyncStatus } from '../context/FinanceContext';
import type { MovementDraft } from './MovementForm';
import { NumericKeypad } from './NumericKeypad';

const expenseCategories = ['Combustible', 'Peaje', 'Alimentación', 'Mantenimiento', 'Otro'];
const SUGGESTION_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;
const VOICE_WIDGET_STORAGE_KEY = 'nexochek.voice-widget.enabled.v1';
type VoiceCaptureSource = 'form' | 'widget';

interface SpeechRecognitionAlternativeLike { transcript: string }
interface SpeechRecognitionResultLike extends ArrayLike<SpeechRecognitionAlternativeLike> {}
interface SpeechRecognitionEventLike { results: ArrayLike<SpeechRecognitionResultLike> }
interface SpeechRecognitionErrorEventLike { error?: string }
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface VoiceCaptureState {
  source: VoiceCaptureSource;
  transcript: string;
  handled: boolean;
  failed: boolean;
}
type WindowWithSpeechRecognition = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

function speechRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  const browserWindow = window as WindowWithSpeechRecognition;
  return browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;
}

function paymentChipLabel(label: string, method: PaymentMethod) {
  if (method === 'cash') return 'Efectivo';
  return label.replace(/\s+\([^)]*\)$/, '');
}

function readableAmount(amount: number, currency: UserSettings['currency']) {
  return formatMoney(amount, currency, { decimals: Number.isInteger(amount) ? 0 : 2 });
}

function readVoiceWidgetPreference() {
  if (typeof window === 'undefined') return false;
  try { return window.localStorage.getItem(VOICE_WIDGET_STORAGE_KEY) === 'true'; }
  catch { return false; }
}

function speechErrorMessage(code: string) {
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'No se concedió permiso para usar el micrófono. Habilítalo en los permisos del sitio y vuelve a intentarlo.';
  if (code === 'audio-capture') return 'No se encontró un micrófono disponible. Revisa el dispositivo de audio.';
  if (code === 'no-speech') return 'No se detectó voz. Habla cerca del micrófono y vuelve a intentarlo.';
  if (code === 'network') return 'No se pudo completar el reconocimiento. Revisa tu conexión y vuelve a intentarlo.';
  if (code === 'language-not-supported') return 'Este navegador no admite el reconocimiento de voz en español.';
  if (code === 'aborted') return '';
  return 'No se pudo completar el dictado. Revisa el permiso del micrófono y vuelve a intentarlo.';
}

export function QuickMovementEntry({
  settings,
  platformId,
  movements,
  syncStatus,
  pendingSyncCount,
  onPlatformChange,
  onSave,
}: {
  settings: UserSettings;
  platformId: string;
  movements: Movement[];
  syncStatus: FinanceSyncStatus;
  pendingSyncCount: number;
  onPlatformChange: (id: string) => void;
  onSave: (draft: MovementDraft) => unknown;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceCaptureRef = useRef<VoiceCaptureState | null>(null);
  const keypadId = useId();
  const voiceHelpId = useId();
  const [type, setType] = useState<'income' | 'expense'>('income');
  const [amount, setAmount] = useState('');
  const [keypadOpen, setKeypadOpen] = useState(false);
  const mobileKeypadEnabled = useMobileKeypad();
  const [tip, setTip] = useState('');
  const [tipVisible, setTipVisible] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [km, setKm] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState(expenseCategories[0]);
  const [encomienda, setEncomienda] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [voicePreview, setVoicePreview] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceSource, setVoiceSource] = useState<VoiceCaptureSource | null>(null);
  const [voiceLiveText, setVoiceLiveText] = useState('');
  const [voiceWidgetEnabled, setVoiceWidgetEnabled] = useState(readVoiceWidgetPreference);
  const [voiceWidgetOpen, setVoiceWidgetOpen] = useState(false);
  const [voiceWidgetTranscript, setVoiceWidgetTranscript] = useState('');
  const [voiceWidgetError, setVoiceWidgetError] = useState('');
  const activePlatform = settings.platforms.find((platform) => platform.id === platformId) || settings.platforms[0];
  const activePlatformId = activePlatform?.id || 'particular';
  const accentColor = activePlatform?.color || '#7164d8';
  const accentStyle = { '--entry-accent': accentColor } as CSSProperties;
  const methods = useMemo(() => paymentOptions(settings.country), [settings.country]);
  const SpeechRecognition = speechRecognitionConstructor();
  const currentTime = Date.now();
  const frequentAmounts = useMemo(() => {
    const recent = movements.filter((movement) => {
      const created = new Date(movement.createdAt).getTime();
      return movement.type === type
        && movement.platformId === activePlatformId
        && Number.isFinite(movement.amount)
        && movement.amount > 0
        && created <= currentTime
        && created >= currentTime - SUGGESTION_WINDOW_MS;
    });
    const candidates = recent.length >= 3 ? recent : movements.filter((movement) => movement.type === type && movement.platformId === activePlatformId && Number.isFinite(movement.amount) && movement.amount > 0);
    const counts = new Map<string, { amount: number; count: number; latest: number }>();
    candidates.forEach((movement) => {
      const amountKey = (Math.round(movement.amount * 100) / 100).toFixed(2);
      const latest = new Date(movement.createdAt).getTime();
      const existing = counts.get(amountKey);
      counts.set(amountKey, {
        amount: Number(amountKey),
        count: (existing?.count || 0) + 1,
        latest: Math.max(existing?.latest || 0, Number.isFinite(latest) ? latest : 0),
      });
    });
    return [...counts.values()]
      .sort((a, b) => b.count - a.count || b.latest - a.latest)
      .slice(0, 4)
      .map((item) => item.amount);
  }, [activePlatformId, currentTime, movements, type]);

  const closeKeypad = () => {
    setKeypadOpen(false);
    amountInputRef.current?.blur();
  };
  const dismissKeypadForOtherControl = (event: PointerEvent<HTMLFormElement>) => {
    if (!keypadOpen) return;
    const target = event.target;
    if (!(target instanceof Element) || target.closest('[data-numeric-keypad]') || target === amountInputRef.current) return;
    closeKeypad();
  };
  useEffect(() => {
    if (!mobileKeypadEnabled) setKeypadOpen(false);
  }, [mobileKeypadEnabled]);

  useEffect(() => {
    if (!methods.some((method) => method.id === paymentMethod)) setPaymentMethod('cash');
  }, [methods, paymentMethod]);

  useEffect(() => {
    try { window.localStorage.setItem(VOICE_WIDGET_STORAGE_KEY, voiceWidgetEnabled ? 'true' : 'false'); }
    catch { /* The preference remains usable for this visit when storage is unavailable. */ }
  }, [voiceWidgetEnabled]);

  useEffect(() => () => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    voiceCaptureRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.stop();
    }
  }, []);

  const clearMessages = () => {
    setError('');
    setFeedback('');
    setVoicePreview('');
    setVoiceWidgetError('');
  };
  const changeAmount = (value: string) => {
    setAmount(value);
    clearMessages();
  };
  const changeType = (nextType: 'income' | 'expense') => {
    setType(nextType);
    clearMessages();
  };
  const changeEntryPlatform = (nextPlatformId: string) => {
    onPlatformChange(nextPlatformId);
    clearMessages();
  };
  const toggleTip = () => {
    if (tipVisible) setTip('');
    setTipVisible(!tipVisible);
    clearMessages();
  };

  const applyVoiceTranscript = (rawTranscript: string, source: VoiceCaptureSource) => {
    const transcript = rawTranscript.trim();
    const parsed = parseQuickVoiceEntry(transcript, settings, activePlatformId, type);
    if (!parsed) {
      const message = 'No reconocí datos para registrar. Prueba con «me gasté 8 en gasolina», «servicio de 12 en Uber» o «12 más 5 de propina».';
      setError(message);
      setFeedback('');
      setVoicePreview('');
      if (source === 'widget') setVoiceWidgetError(message);
      return;
    }

    const nextType = parsed.type;
    const nextAmount = parsed.amount !== undefined ? String(parsed.amount).replace('.', ',') : amount;
    const nextTip = parsed.tip !== undefined ? String(parsed.tip).replace('.', ',') : tip;
    const nextTipVisible = parsed.tip !== undefined ? true : tipVisible;
    const nextKm = parsed.km !== undefined ? String(parsed.km).replace('.', ',') : km;
    const nextNote = parsed.note !== undefined ? parsed.note : note;
    const nextCategory = parsed.type === 'expense' ? parsed.category || expenseCategories[0] : category;
    const nextEncomienda = parsed.encomienda ? true : encomienda;
    const nextPaymentMethod = parsed.paymentMethod || paymentMethod;
    const nextPlatformId = parsed.platformId || activePlatformId;
    setType(nextType);
    setAmount(nextAmount);
    setTip(nextTip);
    setTipVisible(nextTipVisible);
    setKm(nextKm);
    setNote(nextNote);
    setCategory(nextCategory);
    setEncomienda(nextEncomienda);
    setPaymentMethod(nextPaymentMethod);
    if (parsed.platformId) onPlatformChange(parsed.platformId);
    setError('');
    setVoiceWidgetError('');

    const matchedPlatform = settings.platforms.find((platform) => platform.id === nextPlatformId);
    const detectedDetails = [
      `${nextType === 'income' ? 'Ingreso' : 'Gasto'}${parsed.amount !== undefined ? ` ${readableAmount(parsed.amount, settings.currency)}` : ' · monto pendiente'}`,
      matchedPlatform ? `Registrar en ${matchedPlatform.name}` : '',
      nextType === 'expense' ? nextCategory : '',
      parsed.tip !== undefined ? `propina ${readableAmount(parsed.tip, settings.currency)}` : '',
      parsed.km !== undefined ? `${parsed.km} km` : '',
      nextEncomienda && nextType === 'income' ? 'Encomienda' : '',
      parsed.paymentMethod ? paymentChipLabel(paymentMethodLabel(parsed.paymentMethod, settings.country), parsed.paymentMethod) : '',
      parsed.note ? `nota: ${parsed.note}` : '',
    ].filter(Boolean).join(' · ');
    const calculationCopy = parsed.calculation && parsed.amount !== undefined
      ? `Cálculo: ${parsed.calculation} = ${readableAmount(parsed.amount, settings.currency)}. `
      : '';
    const amountMissing = !nextAmount.trim();
    const nextStep = amountMissing
      ? 'Completa el monto y toca Guardar para confirmar.'
      : 'Revisa los datos y toca Guardar para confirmar.';
    const keypadPreview = [
      parsed.calculation && parsed.amount !== undefined ? `${parsed.calculation} = ${readableAmount(parsed.amount, settings.currency)}` : '',
      detectedDetails,
      amountMissing ? 'Monto pendiente' : 'Toca Guardar para confirmar',
    ].filter(Boolean).join(' · ');
    setVoicePreview(keypadPreview);
    setFeedback(`Dictado: «${transcript}». ${calculationCopy}${detectedDetails ? `${detectedDetails}. ` : ''}${nextStep}`);
    if (source === 'widget') {
      setVoiceWidgetTranscript(transcript);
      setVoiceWidgetOpen(true);
    } else {
      setVoiceWidgetTranscript('');
    }
  };

  const startVoiceEntry = (source: VoiceCaptureSource = 'form') => {
    if (recognitionRef.current) {
      if (voiceCaptureRef.current?.source === source) {
        recognitionRef.current.stop();
        return;
      }
      const message = 'Detén el dictado actual antes de cambiar de micrófono.';
      setError(message);
      if (source === 'widget') setVoiceWidgetError(message);
      return;
    }
    const Recognition = speechRecognitionConstructor();
    if (!Recognition) {
      const message = 'Este navegador no admite el dictado por voz. Puedes escribir el movimiento manualmente.';
      setError(message);
      if (source === 'widget') setVoiceWidgetError(message);
      return;
    }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      const message = 'El dictado requiere una conexión segura. Abre Nexochek mediante HTTPS y vuelve a intentarlo.';
      setError(message);
      if (source === 'widget') setVoiceWidgetError(message);
      return;
    }

    const recognition = new Recognition();
    const capture: VoiceCaptureState = { source, transcript: '', handled: false, failed: false };
    recognition.lang = `es-${settings.country}`;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const results = Array.from(event.results);
      capture.transcript = results.map((result) => result[0]?.transcript || '').join(' ').trim();
      setVoiceLiveText(capture.transcript);
    };
    recognition.onerror = (event) => {
      const message = speechErrorMessage(event.error || '');
      if (!message) return;
      capture.failed = true;
      setError(message);
      setFeedback('');
      setVoicePreview('');
      if (source === 'widget') setVoiceWidgetError(message);
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      if (voiceCaptureRef.current === capture) voiceCaptureRef.current = null;
      setVoiceListening(false);
      setVoiceSource(null);
      if (capture.transcript && !capture.handled && !capture.failed) {
        capture.handled = true;
        applyVoiceTranscript(capture.transcript, source);
      } else if (!capture.transcript && !capture.failed) {
        const message = 'No se detectó voz. Acércate al micrófono y vuelve a intentarlo.';
        setError(message);
        if (source === 'widget') setVoiceWidgetError(message);
      }
    };
    recognitionRef.current = recognition;
    voiceCaptureRef.current = capture;
    setVoiceSource(source);
    setVoiceListening(true);
    setVoiceLiveText('');
    setError('');
    setFeedback('');
    setVoicePreview('');
    setVoiceWidgetError('');
    closeKeypad();
    if (source === 'widget') {
      setVoiceWidgetTranscript('');
      setVoiceWidgetOpen(true);
    } else {
      setVoiceWidgetTranscript('');
    }
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      voiceCaptureRef.current = null;
      setVoiceListening(false);
      setVoiceSource(null);
      const message = 'El micrófono no está disponible en este momento. Revisa los permisos del navegador.';
      setError(message);
      if (source === 'widget') setVoiceWidgetError(message);
    }
  };

  const toggleVoiceWidget = () => {
    const nextEnabled = !voiceWidgetEnabled;
    setVoiceWidgetEnabled(nextEnabled);
    if (nextEnabled) return;
    const capture = voiceCaptureRef.current;
    if (capture?.source === 'widget') {
      capture.failed = true;
      capture.handled = true;
      recognitionRef.current?.stop();
    }
    setVoiceWidgetOpen(false);
    setVoiceWidgetTranscript('');
    setVoiceWidgetError('');
  };

  const closeVoiceWidget = () => {
    const capture = voiceCaptureRef.current;
    if (capture?.source === 'widget') {
      capture.failed = true;
      capture.handled = true;
      recognitionRef.current?.stop();
    }
    setVoiceWidgetOpen(false);
  };

  const toggleVoiceWidgetPanel = () => {
    if (voiceWidgetOpen) closeVoiceWidget();
    else {
      closeKeypad();
      setVoiceWidgetOpen(true);
    }
  };

  const saveWidgetEntry = () => {
    if (saveEntry()) {
      setVoiceWidgetOpen(false);
      setVoiceWidgetTranscript('');
      setVoiceWidgetError('');
    }
  };

  const saveEntry = () => {
    const normalizedAmount = amount.trim().replace(',', '.');
    const amountPattern = /^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/;
    const numericAmount = Number(normalizedAmount);
    if (!amountPattern.test(normalizedAmount) || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 99_999_999_999_999.99) {
      const message = 'Escribe un monto positivo de hasta 14 cifras y dos decimales.';
      setError(message);
      setFeedback('');
      if (voiceWidgetOpen && voiceWidgetTranscript) setVoiceWidgetError(message);
      return false;
    }

    const normalizedTip = type === 'income' && tipVisible ? tip.trim().replace(',', '.') : '';
    const normalizedKm = km.trim().replace(',', '.');
    const numericTip = normalizedTip ? Number(normalizedTip) : 0;
    const numericKm = normalizedKm ? Number(normalizedKm) : 0;
    const validTip = !normalizedTip || amountPattern.test(normalizedTip);
    const validKm = !normalizedKm || /^(?:\d{1,8}(?:\.\d{1,2})?|\.\d{1,2})$/.test(normalizedKm);
    if (!validTip || !validKm || !Number.isFinite(numericTip) || numericTip < 0 || !Number.isFinite(numericKm) || numericKm < 0 || numericKm > 99_999_999.99) {
      const message = 'Revisa la propina y los kilómetros: usa hasta dos decimales.';
      setError(message);
      setFeedback('');
      if (voiceWidgetOpen && voiceWidgetTranscript) setVoiceWidgetError(message);
      return false;
    }

    if (voiceCaptureRef.current) {
      voiceCaptureRef.current.failed = true;
      voiceCaptureRef.current.handled = true;
      recognitionRef.current?.stop();
    }
    onSave({
      type,
      amount: numericAmount,
      tip: type === 'income' && tipVisible ? numericTip : 0,
      platformId: activePlatformId,
      paymentMethod,
      category: type === 'expense' ? category : encomienda ? 'Encomienda' : undefined,
      km: numericKm || undefined,
      note: note.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    closeKeypad();

    setAmount('');
    setTip('');
    setTipVisible(false);
    setKm('');
    setNote('');
    setEncomienda(false);
    setError('');
    setVoicePreview('');
    setVoiceLiveText('');
    setVoiceWidgetTranscript('');
    setVoiceWidgetError('');
    setVoiceWidgetOpen(false);
    setFeedback(`${type === 'income' ? 'Ingreso' : 'Gasto'} guardado en ${activePlatform?.name || 'NexoCheck'}.`);
    return true;
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    saveEntry();
  };

  const syncCopy = syncStatus === 'offline'
    ? pendingSyncCount ? `${pendingSyncCount} pendiente${pendingSyncCount === 1 ? '' : 's'} · sin conexión` : 'Sin conexión'
    : syncStatus === 'pending'
      ? pendingSyncCount ? `Sincronizando · ${pendingSyncCount}` : 'Conectando'
      : syncStatus === 'synced' ? 'Sincronizado' : 'Solo en este dispositivo';
  const widgetAmountNormalized = amount.trim().replace(',', '.');
  const widgetAmountNumber = Number(widgetAmountNormalized);
  const widgetAmountLabel = amount.trim()
    ? /^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/.test(widgetAmountNormalized) && Number.isFinite(widgetAmountNumber)
      ? readableAmount(widgetAmountNumber, settings.currency)
      : amount.trim()
    : 'Pendiente';

  return <>
  <section className="panel quick-entry-panel" style={accentStyle} aria-label="Registro rápido por empresa">
    <div className="quick-entry-heading">
      <div>
        <span className="panel-kicker">REGISTRO RÁPIDO</span>
        <h2>Anota un movimiento</h2>
      </div>
      <div className="quick-entry-heading-actions">
        <button className={`quick-entry-widget-toggle${voiceWidgetEnabled ? ' is-enabled' : ''}`} type="button" aria-pressed={voiceWidgetEnabled} title={voiceWidgetEnabled ? 'Ocultar el micrófono flotante' : 'Mostrar el micrófono flotante'} onClick={toggleVoiceWidget}>
          <Mic size={14} /><span>Micrófono flotante</span><span className="quick-entry-widget-state">{voiceWidgetEnabled ? 'Activo' : 'Opcional'}</span>
        </button>
        <span className={`quick-entry-sync-status is-${syncStatus}`} role="status" aria-live="polite" title={syncStatus === 'local' ? 'Este espacio se guarda en el dispositivo.' : syncStatus === 'offline' ? 'Los movimientos nuevos quedan guardados localmente para sincronizarse cuando vuelva la conexión.' : syncStatus === 'pending' ? 'Guardamos los movimientos en este dispositivo mientras se sincronizan.' : 'Los movimientos pendientes ya están sincronizados.'}>
          <span aria-hidden="true" />{syncCopy}
        </span>
      </div>
    </div>

    <form ref={formRef} className="quick-entry-form" onSubmit={submit} onPointerDownCapture={dismissKeypadForOtherControl}>
      <div className="quick-entry-controls">
        <div className="quick-entry-company-choice">
          <span className="quick-entry-company-badge" style={{ backgroundColor: accentColor }}>{activePlatform?.logoData ? <img src={activePlatform.logoData} alt="" draggable={false} /> : activePlatform?.badge || 'N'}</span>
          <label>
            <span>REGISTRAR EN</span>
            <span className="quick-entry-select-wrap"><select value={activePlatformId} onChange={(event) => changeEntryPlatform(event.target.value)} aria-label="Empresa de registro">{settings.platforms.map((platform) => <option key={platform.id} value={platform.id}>{platform.name}</option>)}</select><ChevronDown size={16} /></span>
          </label>
        </div>
        <div className="quick-entry-type-switch" role="group" aria-label="Tipo de movimiento">
          <button type="button" className={type === 'income' ? 'is-active income' : ''} aria-pressed={type === 'income'} onClick={() => changeType('income')}><ArrowDownLeft size={17} />Ingreso</button>
          <button type="button" className={type === 'expense' ? 'is-active expense' : ''} aria-pressed={type === 'expense'} onClick={() => changeType('expense')}><ArrowUpRight size={17} />Gasto</button>
        </div>
      </div>

      <div className="quick-entry-amount-row">
        <label className="quick-entry-amount-field">
          <span className="quick-entry-field-label">MONTO · {settings.currency}</span>
          <span className="quick-entry-amount-input"><span>{settings.currency}</span><input ref={amountInputRef} id="quick-entry-amount" type="text" inputMode={mobileKeypadEnabled ? 'none' : 'decimal'} enterKeyHint="done" autoComplete="off" maxLength={17} placeholder="0,00" value={amount} onChange={(event) => changeAmount(event.target.value)} aria-label="Monto del movimiento" aria-controls={keypadId} aria-expanded={keypadOpen} onFocus={() => { if (mobileKeypadEnabled) setKeypadOpen(true); }} onClick={() => { if (mobileKeypadEnabled) setKeypadOpen(true); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); formRef.current?.requestSubmit(); } }} /><span className="quick-entry-amount-preview">{amount ? amount.replace('.', ',') : 'Listo para anotar'}</span></span>
        </label>
        <button className={`quick-entry-plus-button${type === 'expense' ? ' is-expense' : ''}`} type="submit" aria-label={`Guardar ${type === 'income' ? 'ingreso' : 'gasto'} en ${activePlatform?.name || 'empresa'}`} title="Guardar movimiento" style={accentStyle}><Plus size={22} /><span>Guardar</span></button>
      </div>

      <div className="quick-entry-actions-row">
        {frequentAmounts.length > 0 && <div className="quick-entry-frequent">
          <span className="quick-entry-field-label">MONTOS FRECUENTES · {activePlatform?.name || 'CANAL ACTIVO'}</span>
          <div className="quick-entry-frequent-chips" role="group" aria-label={`Montos frecuentes para ${type === 'income' ? 'ingresos' : 'gastos'} en ${activePlatform?.name || 'el canal activo'}`}>
            {frequentAmounts.map((frequentAmount) => <button type="button" key={frequentAmount.toFixed(2)} className="quick-entry-frequent-chip" onClick={() => changeAmount(String(frequentAmount).replace('.', ','))} aria-label={`Usar monto ${readableAmount(frequentAmount, settings.currency)}`} title="Rellenar monto; todavía debes confirmar el registro">{readableAmount(frequentAmount, settings.currency)}</button>)}
          </div>
        </div>}
        <div className="quick-entry-voice-column">
          <button className={`quick-entry-voice-button${voiceListening && voiceSource === 'form' ? ' is-listening' : ''}`} type="button" onClick={() => startVoiceEntry('form')} disabled={!SpeechRecognition || (voiceListening && voiceSource === 'widget')} aria-label={voiceListening && voiceSource === 'form' ? 'Detener dictado por voz' : 'Dictar movimiento por voz'} aria-describedby={voiceHelpId} title={!SpeechRecognition ? 'Este navegador no admite dictado por voz' : voiceListening && voiceSource === 'widget' ? 'El micrófono flotante está escuchando' : voiceListening ? 'Detener dictado' : 'Dictar movimiento en español'}>
            {voiceListening && voiceSource === 'form' ? <MicOff size={21} /> : <Mic size={21} />}
          </button>
          <small id={voiceHelpId} className="quick-entry-voice-guidance">Revise los datos y dele guardar.</small>
          <span className="quick-entry-voice-status" role="status" aria-live="polite">{!SpeechRecognition ? 'Dictado no disponible en este navegador.' : voiceListening && voiceSource === 'form' ? 'Escuchando…' : voiceListening && voiceSource === 'widget' ? 'Micrófono flotante activo.' : 'Dictado en español'}</span>
        </div>
      </div>

      <div className="quick-entry-details-grid">
        {tipVisible && type === 'income' && <label className="quick-entry-field"><span>Propina · {settings.currency}</span><input type="text" inputMode="decimal" maxLength={17} value={tip} onChange={(event) => { setTip(event.target.value); clearMessages(); }} placeholder="0" aria-label="Monto de propina" /></label>}
        <label className="quick-entry-field"><span><Bike size={14} /> KM / viaje</span><input type="text" inputMode="decimal" maxLength={11} value={km} onChange={(event) => { setKm(event.target.value); clearMessages(); }} placeholder="0 km" aria-label="Kilómetros del viaje" /></label>
        <label className="quick-entry-field quick-entry-note"><span><CircleHelp size={14} /> Nota / comentario</span><input type="text" maxLength={1000} value={note} onChange={(event) => { setNote(event.target.value); clearMessages(); }} placeholder="Ej. El cliente me pagó" aria-label="Nota o comentario" /></label>
      </div>

      <div className="quick-entry-detail-block">
        <span className="quick-entry-field-label">DETALLES RÁPIDOS</span>
        <div className="quick-entry-chips" aria-label="Detalles rápidos desplazables">
          {type === 'income' && <button type="button" className={`quick-entry-chip${tipVisible ? ' is-selected' : ''}`} aria-pressed={tipVisible} onClick={toggleTip}><span>+</span> Propina</button>}
          {methods.map((method) => <button type="button" key={method.id} className={`quick-entry-chip${paymentMethod === method.id ? ' is-selected' : ''}`} aria-pressed={paymentMethod === method.id} onClick={() => { setPaymentMethod(method.id); clearMessages(); }}>{method.id === 'cash' ? <span className="quick-entry-chip-dot" /> : <span className="quick-entry-chip-dot digital" />}{paymentChipLabel(method.label, method.id)}</button>)}
          {type === 'income'
            ? <button type="button" className={`quick-entry-chip${encomienda ? ' is-selected' : ''}`} aria-pressed={encomienda} onClick={() => { setEncomienda((value) => !value); clearMessages(); }}><Package size={14} />Encomienda</button>
            : expenseCategories.map((item) => <button type="button" key={item} className={`quick-entry-chip${category === item ? ' is-selected' : ''}`} aria-pressed={category === item} onClick={() => { setCategory(item); clearMessages(); }}><Clock3 size={13} />{item}</button>)}
        </div>
      </div>

      {error && <p className="quick-entry-error" role="alert">{error}</p>}
      {feedback && !error && <p className="quick-entry-feedback" role="status" aria-live="polite"><Check size={15} />{feedback}</p>}

      <NumericKeypad
        id={keypadId}
        open={keypadOpen}
        value={amount}
        onChange={changeAmount}
        onEnter={() => formRef.current?.requestSubmit()}
        onClose={closeKeypad}
        onVoice={startVoiceEntry}
        voiceAvailable={Boolean(SpeechRecognition)}
        voiceListening={voiceListening}
        voiceSummary={voicePreview}
        companyName={activePlatform?.name || 'Empresa'}
        companyBadge={activePlatform?.badge || 'N'}
        companyLogo={activePlatform?.logoData}
        accentColor={accentColor}
      />
    </form>
  </section>
  {voiceWidgetEnabled && typeof document !== 'undefined' && createPortal(<>
    <button className={`quick-voice-widget-launcher${voiceWidgetOpen ? ' is-open' : ''}${voiceListening && voiceSource === 'widget' ? ' is-listening' : ''}`} type="button" aria-label={voiceWidgetOpen ? 'Cerrar dictado por voz' : 'Abrir dictado por voz'} aria-haspopup="dialog" aria-expanded={voiceWidgetOpen} title={voiceWidgetOpen ? 'Cerrar dictado por voz' : 'Dictar un movimiento con el micrófono flotante'} onClick={toggleVoiceWidgetPanel} style={accentStyle}>
      {voiceListening && voiceSource === 'widget' ? <MicOff size={19} /> : <Mic size={19} />}<span>Dictar</span>
    </button>
    {voiceWidgetOpen && <section className="quick-voice-widget-panel" style={accentStyle} role="dialog" aria-label="Micrófono flotante para dictar movimientos">
      <header className="quick-voice-widget-header">
        <span className="quick-voice-widget-header-icon"><Mic size={16} /></span>
        <div><strong>Dictado rápido</strong><small>Español · revisa antes de guardar</small></div>
        <button className="quick-voice-widget-close" type="button" aria-label="Cerrar dictado por voz" title="Cerrar" onClick={closeVoiceWidget}><X size={16} /></button>
      </header>
      <div className="quick-voice-widget-body">
        {voiceWidgetTranscript ? <>
          <div className="quick-voice-widget-transcript"><span>LECTURA</span><p>“{voiceWidgetTranscript}”</p></div>
          <dl className="quick-voice-widget-summary">
            <div><dt>Movimiento</dt><dd>{type === 'income' ? 'Ingreso' : 'Gasto'}</dd></div>
            <div><dt>Monto</dt><dd>{widgetAmountLabel}</dd></div>
            <div><dt>Empresa</dt><dd>{activePlatform?.name || 'Sin empresa seleccionada'}</dd></div>
            <div><dt>Forma de pago</dt><dd>{paymentChipLabel(paymentMethodLabel(paymentMethod, settings.country), paymentMethod)}</dd></div>
            {type === 'expense' && <div><dt>Categoría</dt><dd>{category}</dd></div>}
            {type === 'income' && tipVisible && <div><dt>Propina</dt><dd>{tip.trim() ? `${settings.currency} ${tip.trim()}` : 'Pendiente'}</dd></div>}
            {km.trim() && <div><dt>Kilómetros</dt><dd>{km.trim()} km</dd></div>}
            {type === 'income' && encomienda && <div><dt>Detalle</dt><dd>Encomienda</dd></div>}
            {note.trim() && <div><dt>Concepto / nota</dt><dd>{note.trim()}</dd></div>}
          </dl>
          <p className="quick-voice-widget-reminder">Revise los datos y dele guardar.</p>
          {voiceWidgetError && <p className="quick-voice-widget-error" role="alert">{voiceWidgetError}</p>}
          <div className="quick-voice-widget-actions">
            <button className="quick-voice-widget-edit" type="button" onClick={() => {
              setVoiceWidgetTranscript('');
              setVoiceWidgetError('');
              setVoiceWidgetOpen(false);
              setVoiceLiveText('');
              setVoicePreview('');
              setError('');
              setFeedback('Dictado cargado. Ajusta los campos en Registro rápido o vuelve a dictar.');
              formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}><SquarePen size={15} />Editar</button>
            <button className="quick-voice-widget-save" type="button" onClick={saveWidgetEntry} style={accentStyle}><Check size={16} />Guardar</button>
          </div>
        </> : <>
          {!SpeechRecognition
            ? <p className="quick-voice-widget-unavailable" role="status">Este navegador no admite dictado por voz. Puedes seguir anotando el movimiento manualmente.</p>
            : <>
              <p className="quick-voice-widget-description">Dicta un ingreso o gasto, el concepto, los kilómetros, la propina y la forma de pago. No se guarda hasta que lo confirmes.</p>
              {voiceListening && voiceSource === 'form' && <p className="quick-voice-widget-error" role="status">El micrófono de Registro rápido está escuchando. Deténlo antes de usar este widget.</p>}
              {voiceListening && voiceSource === 'widget' && <p className="quick-voice-widget-live" role="status">{voiceLiveText ? <><strong>Escuchando:</strong> {voiceLiveText}</> : <><strong>Escuchando…</strong> Habla ahora.</>}</p>}
              {voiceWidgetError && <p className="quick-voice-widget-error" role="alert">{voiceWidgetError}</p>}
              <button className={`quick-voice-widget-listen${voiceListening && voiceSource === 'widget' ? ' is-listening' : ''}`} type="button" onClick={() => startVoiceEntry('widget')} disabled={voiceListening && voiceSource === 'form'}>
                {voiceListening && voiceSource === 'widget' ? <MicOff size={17} /> : <Mic size={17} />}{voiceListening && voiceSource === 'widget' ? 'Detener dictado' : 'Empezar dictado'}
              </button>
              <small className="quick-voice-widget-example">Ejemplo: «Me gasté 8 en gasolina por Nequi y recorrí 6 km».</small>
            </>}
        </>}
      </div>
    </section>}
  </>, document.body)}
  </>;
}
