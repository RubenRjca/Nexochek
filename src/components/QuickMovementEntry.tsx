import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, Bike, Check, ChevronDown, CircleHelp, Clock3, Mic, MicOff, Package, Plus } from 'lucide-react';
import { useMobileKeypad } from '../hooks/useMobileKeypad';
import { formatMoney } from '../lib/format';
import { matchQuickVoicePlatformChoice, parseQuickVoiceEntry, type QuickVoicePlatformChoice } from '../lib/quickEntryVoice';
import { paymentMethodLabel, paymentOptions } from '../lib/paymentMethods';
import type { Movement, PaymentMethod, UserSettings } from '../types';
import type { FinanceSyncStatus } from '../context/FinanceContext';
import type { MovementDraft } from './MovementForm';
import { NumericKeypad } from './NumericKeypad';

const expenseCategories = ['Combustible', 'Peaje', 'Alimentación', 'Mantenimiento', 'Otro'];
const SUGGESTION_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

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

function isPlatformChoiceOnly(remainingText: string) {
  return !remainingText
    .replace(/\b(?:quiero|selecciona|seleccionar|selecciono|elige|elijo|escoge|escojo|usa|usar|empresa|compania|canal|opcion|registro|registrar|por|favor|a|al|la|el|de|del|en|para)\b/g, ' ')
    .replace(/[^a-z0-9]/g, ' ')
    .trim();
}

function platformChoiceQuestion(choices: QuickVoicePlatformChoice[]) {
  return choices.length === 2
    ? `¿${choices[0].name} o ${choices[1].name}?`
    : '¿Cuál empresa deseas usar?';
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
  const [pendingPlatformChoices, setPendingPlatformChoices] = useState<QuickVoicePlatformChoice[]>([]);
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
    setPendingPlatformChoices([]);
    clearMessages();
  };
  const toggleTip = () => {
    if (tipVisible) setTip('');
    setTipVisible(!tipVisible);
    clearMessages();
  };

  const choosePendingPlatform = (choice: QuickVoicePlatformChoice) => {
    onPlatformChange(choice.platformId);
    setPendingPlatformChoices([]);
    setError('');
    setVoicePreview(`Empresa: ${choice.name} · Toca Guardar para confirmar el movimiento.`);
    setFeedback(`Empresa seleccionada: ${choice.name}. Revisa los datos y toca Guardar para confirmar.`);
  };

  const applyVoiceTranscript = (rawTranscript: string) => {
    const transcript = rawTranscript.trim();
    const pendingSelection = matchQuickVoicePlatformChoice(transcript, pendingPlatformChoices);
    if (pendingSelection && isPlatformChoiceOnly(pendingSelection.remainingText)) {
      const choice = pendingPlatformChoices.find((item) => item.platformId === pendingSelection.platformId);
      if (choice) choosePendingPlatform(choice);
      return;
    }

    const parsed = parseQuickVoiceEntry(transcript, settings, activePlatformId, type);
    if (!parsed) {
      const message = 'No reconocí datos para registrar. Prueba con «me gasté 8 en gasolina», «servicio de 12 en Uber» o «12 más 5 de propina».';
      setError(message);
      setFeedback('');
      setVoicePreview('');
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
    const nextPlatformId = parsed.platformId || pendingSelection?.platformId || activePlatformId;
    const nextPlatformChoices = parsed.platformChoices?.length
      ? parsed.platformChoices
      : parsed.platformId || pendingSelection
        ? []
        : pendingPlatformChoices;
    const needsPlatformChoice = nextPlatformChoices.length > 0;
    setType(nextType);
    setAmount(nextAmount);
    setTip(nextTip);
    setTipVisible(nextTipVisible);
    setKm(nextKm);
    setNote(nextNote);
    setCategory(nextCategory);
    setEncomienda(nextEncomienda);
    setPaymentMethod(nextPaymentMethod);
    setPendingPlatformChoices(nextPlatformChoices);
    if (nextPlatformId !== activePlatformId && !needsPlatformChoice) onPlatformChange(nextPlatformId);
    setError('');

    const matchedPlatform = settings.platforms.find((platform) => platform.id === nextPlatformId);
    const detectedDetails = [
      `${nextType === 'income' ? 'Ingreso' : 'Gasto'}${parsed.amount !== undefined ? ` ${readableAmount(parsed.amount, settings.currency)}` : ' · monto pendiente'}`,
      needsPlatformChoice ? 'Empresa pendiente de elegir' : matchedPlatform ? `Registrar en ${matchedPlatform.name}` : '',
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
    const nextStep = needsPlatformChoice
      ? 'Elige la modalidad, revisa los datos y toca Guardar para confirmar.'
      : amountMissing
        ? 'Completa el monto y toca Guardar para confirmar.'
        : 'Revisa los datos y toca Guardar para confirmar.';
    const keypadPreview = [
      parsed.calculation && parsed.amount !== undefined ? `${parsed.calculation} = ${readableAmount(parsed.amount, settings.currency)}` : '',
      detectedDetails,
      needsPlatformChoice ? platformChoiceQuestion(nextPlatformChoices) : '',
      amountMissing ? 'Monto pendiente' : 'Toca Guardar para confirmar',
    ].filter(Boolean).join(' · ');
    setVoicePreview(keypadPreview);
    setFeedback(`Dictado: «${transcript}». ${calculationCopy}${detectedDetails ? `${detectedDetails}. ` : ''}${nextStep}`);
  };

  const startVoiceEntry = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    const Recognition = speechRecognitionConstructor();
    if (!Recognition) {
      setError('Este navegador no admite el dictado por voz. Puedes escribir el movimiento manualmente.');
      return;
    }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setError('El dictado requiere una conexión segura. Abre Nexochek mediante HTTPS y vuelve a intentarlo.');
      return;
    }

    const recognition = new Recognition();
    const capture: VoiceCaptureState = { transcript: '', handled: false, failed: false };
    recognition.lang = `es-${settings.country}`;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const results = Array.from(event.results);
      capture.transcript = results.map((result) => result[0]?.transcript || '').join(' ').trim();
    };
    recognition.onerror = (event) => {
      const message = speechErrorMessage(event.error || '');
      if (!message) return;
      capture.failed = true;
      setError(message);
      setFeedback('');
      setVoicePreview('');
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      if (voiceCaptureRef.current === capture) voiceCaptureRef.current = null;
      setVoiceListening(false);
      if (capture.transcript && !capture.handled && !capture.failed) {
        capture.handled = true;
        applyVoiceTranscript(capture.transcript);
      } else if (!capture.transcript && !capture.failed) {
        setError('No se detectó voz. Acércate al micrófono y vuelve a intentarlo.');
      }
    };
    recognitionRef.current = recognition;
    voiceCaptureRef.current = capture;
    setVoiceListening(true);
    setError('');
    setFeedback('');
    setVoicePreview('');
    closeKeypad();
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      voiceCaptureRef.current = null;
      setVoiceListening(false);
      setError('El micrófono no está disponible en este momento. Revisa los permisos del navegador.');
    }
  };

  const saveEntry = () => {
    if (pendingPlatformChoices.length > 0) {
      setError('Elige la modalidad de la empresa antes de guardar el movimiento.');
      setFeedback('');
      return false;
    }

    const normalizedAmount = amount.trim().replace(',', '.');
    const amountPattern = /^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/;
    const numericAmount = Number(normalizedAmount);
    if (!amountPattern.test(normalizedAmount) || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 99_999_999_999_999.99) {
      const message = 'Escribe un monto positivo de hasta 14 cifras y dos decimales.';
      setError(message);
      setFeedback('');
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
    setPendingPlatformChoices([]);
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
  return <>
  <section className="panel quick-entry-panel" style={accentStyle} aria-label="Registro rápido por empresa">
    <div className="quick-entry-heading">
      <div>
        <span className="panel-kicker">REGISTRO RÁPIDO</span>
        <h2>Anota un movimiento</h2>
      </div>
      <div className="quick-entry-heading-actions">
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
        <div className="quick-entry-frequent">
          <span className="quick-entry-field-label">MONTOS FRECUENTES</span>
          <div className="quick-entry-frequent-chips" role="group" aria-label={`Montos frecuentes para ${type === 'income' ? 'ingresos' : 'gastos'} en ${activePlatform?.name || 'el canal activo'}`}>
            {frequentAmounts.length > 0
              ? frequentAmounts.map((frequentAmount) => <button type="button" key={frequentAmount.toFixed(2)} className="quick-entry-frequent-chip" onClick={() => changeAmount(String(frequentAmount).replace('.', ','))} aria-label={`Usar monto ${readableAmount(frequentAmount, settings.currency)}`} title="Rellenar monto; todavía debes confirmar el registro">{readableAmount(frequentAmount, settings.currency)}</button>)
              : <span className="quick-entry-frequent-empty" aria-hidden="true" />}
          </div>
        </div>
        <div className="quick-entry-voice-column">
          <button className={`quick-entry-voice-button${voiceListening ? ' is-listening' : ''}`} type="button" onClick={startVoiceEntry} disabled={!SpeechRecognition} aria-label={voiceListening ? 'Detener dictado por voz' : 'Dictar movimiento por voz'} aria-describedby={voiceHelpId} title={!SpeechRecognition ? 'Este navegador no admite dictado por voz' : voiceListening ? 'Detener dictado' : 'Dictar movimiento en español'}>
            {voiceListening ? <MicOff size={21} /> : <Mic size={21} />}
          </button>
          <small id={voiceHelpId} className="quick-entry-voice-guidance">Revise los datos y dele guardar.</small>
          <span className="quick-entry-voice-status" role="status" aria-live="polite">{!SpeechRecognition ? 'Dictado no disponible en este navegador.' : voiceListening ? 'Escuchando…' : 'Dictado en español'}</span>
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

      {pendingPlatformChoices.length > 0 && <section className="quick-entry-platform-choice" role="group" aria-label="Elegir empresa o modalidad">
        <div>
          <p className="quick-entry-platform-choice-question" role="status" aria-live="polite">{platformChoiceQuestion(pendingPlatformChoices)}</p>
          <small>{SpeechRecognition ? 'Toca una opción o usa el micrófono para dictar la modalidad.' : 'Toca una opción para elegir la modalidad.'}</small>
        </div>
        <div className="quick-entry-platform-choice-buttons">
          {pendingPlatformChoices.map((choice) => <button type="button" key={choice.platformId} onClick={() => choosePendingPlatform(choice)} aria-label={`Registrar en ${choice.name}`}>{choice.name}</button>)}
        </div>
      </section>}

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
  </>;
}
