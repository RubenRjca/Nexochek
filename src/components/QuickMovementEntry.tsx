import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, Bike, Check, ChevronDown, CircleHelp, Clock3, Mic, Package, Plus } from 'lucide-react';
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

interface SpeechRecognitionAlternativeLike { transcript: string }
interface SpeechRecognitionResultLike extends ArrayLike<SpeechRecognitionAlternativeLike> {}
interface SpeechRecognitionEventLike { results: ArrayLike<SpeechRecognitionResultLike> }
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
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
  const keypadId = useId();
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
    recognitionRef.current?.stop();
    recognitionRef.current = null;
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
    clearMessages();
  };
  const toggleTip = () => {
    if (tipVisible) setTip('');
    setTipVisible(!tipVisible);
    clearMessages();
  };

  const startVoiceEntry = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    const Recognition = speechRecognitionConstructor();
    if (!Recognition) return;
    const recognition = new Recognition();
    recognition.lang = `es-${settings.country}`;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim() || '';
      const parsed = parseQuickVoiceEntry(transcript, settings, activePlatformId, type);
      if (!parsed) {
        setError('No reconocí un dato para registrar. Prueba con «servicio de Uber de 12», «gasolina 8» o «12 más 5 en Rappi».');
        setFeedback('');
        setVoicePreview('');
        return;
      }
      setType(parsed.type);
      if (parsed.amount !== undefined) setAmount(String(parsed.amount).replace('.', ','));
      if (parsed.type === 'expense') setCategory(parsed.category || expenseCategories[0]);
      setNote(parsed.note || '');
      if (parsed.tip !== undefined) {
        setTip(String(parsed.tip).replace('.', ','));
        setTipVisible(true);
      }
      if (parsed.km !== undefined) setKm(String(parsed.km).replace('.', ','));
      if (parsed.encomienda) setEncomienda(true);
      if (parsed.paymentMethod) setPaymentMethod(parsed.paymentMethod);
      if (parsed.platformId) onPlatformChange(parsed.platformId);
      setError('');
      const matchedPlatform = settings.platforms.find((platform) => platform.id === parsed.platformId);
      const detectedDetails = [
        parsed.amount !== undefined ? `${parsed.type === 'income' ? 'Ingreso' : 'Gasto'} ${readableAmount(parsed.amount, settings.currency)}` : '',
        matchedPlatform ? `Registrar en ${matchedPlatform.name}` : '',
        parsed.category && parsed.type === 'expense' ? parsed.category : '',
        parsed.tip !== undefined ? `propina ${readableAmount(parsed.tip, settings.currency)}` : '',
        parsed.km !== undefined ? `${parsed.km} km` : '',
        parsed.encomienda ? 'Encomienda' : '',
        parsed.paymentMethod ? paymentChipLabel(paymentMethodLabel(parsed.paymentMethod, settings.country), parsed.paymentMethod) : '',
        parsed.note ? 'nota prellenada' : '',
      ].filter(Boolean).join(' · ');
      const calculationCopy = parsed.calculation && parsed.amount !== undefined
        ? `Cálculo: ${parsed.calculation} = ${readableAmount(parsed.amount, settings.currency)}. `
        : '';
      const amountMissing = parsed.amount === undefined && !amount.trim();
      const nextStep = amountMissing
        ? 'Completa el monto y toca Guardar para confirmar.'
        : 'Revisa los datos y toca Guardar para confirmar.';
      const keypadPreview = [
        parsed.calculation && parsed.amount !== undefined ? `${parsed.calculation} = ${readableAmount(parsed.amount, settings.currency)}` : '',
        detectedDetails,
        amountMissing ? 'Monto pendiente' : 'Toca Enter para confirmar',
      ].filter(Boolean).join(' · ');
      setVoicePreview(keypadPreview);
      setFeedback(`Dictado: «${transcript}». ${calculationCopy}${detectedDetails ? `${detectedDetails}. ` : ''}${nextStep}`);
    };
    recognition.onerror = () => {
      setError('No se pudo completar el dictado. Puedes escribir el movimiento manualmente.');
      setFeedback('');
      setVoicePreview('');
      setVoiceListening(false);
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setVoiceListening(false);
    };
    recognitionRef.current = recognition;
    setVoiceListening(true);
    setError('');
    setFeedback('');
    setVoicePreview('');
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setVoiceListening(false);
      setError('El micrófono no está disponible en este momento.');
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedAmount = amount.trim().replace(',', '.');
    const amountPattern = /^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/;
    const numericAmount = Number(normalizedAmount);
    if (!amountPattern.test(normalizedAmount) || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 99_999_999_999_999.99) {
      setError('Escribe un monto positivo de hasta 14 cifras y dos decimales.');
      setFeedback('');
      return;
    }

    const normalizedTip = type === 'income' && tipVisible ? tip.trim().replace(',', '.') : '';
    const normalizedKm = km.trim().replace(',', '.');
    const numericTip = normalizedTip ? Number(normalizedTip) : 0;
    const numericKm = normalizedKm ? Number(normalizedKm) : 0;
    const validTip = !normalizedTip || amountPattern.test(normalizedTip);
    const validKm = !normalizedKm || /^(?:\d{1,8}(?:\.\d{1,2})?|\.\d{1,2})$/.test(normalizedKm);
    if (!validTip || !validKm || !Number.isFinite(numericTip) || numericTip < 0 || !Number.isFinite(numericKm) || numericKm < 0 || numericKm > 99_999_999.99) {
      setError('Revisa la propina y los kilómetros: usa hasta dos decimales.');
      setFeedback('');
      return;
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
    setFeedback(`${type === 'income' ? 'Ingreso' : 'Gasto'} guardado en ${activePlatform?.name || 'Nexochek'}.`);
  };

  const syncCopy = syncStatus === 'offline'
    ? pendingSyncCount ? `${pendingSyncCount} pendiente${pendingSyncCount === 1 ? '' : 's'} · sin conexión` : 'Sin conexión'
    : syncStatus === 'pending'
      ? pendingSyncCount ? `Sincronizando · ${pendingSyncCount}` : 'Conectando'
      : syncStatus === 'synced' ? 'Sincronizado' : 'Solo en este dispositivo';

  return <section className="panel quick-entry-panel" style={accentStyle} aria-label="Registro rápido por empresa">
    <div className="quick-entry-heading">
      <div>
        <span className="panel-kicker">REGISTRO RÁPIDO</span>
        <h2>Anota un movimiento</h2>
      </div>
      <span className={`quick-entry-sync-status is-${syncStatus}`} role="status" aria-live="polite" title={syncStatus === 'local' ? 'Este espacio se guarda en el dispositivo.' : syncStatus === 'offline' ? 'Los movimientos nuevos quedan guardados localmente para sincronizarse cuando vuelva la conexión.' : syncStatus === 'pending' ? 'Guardamos los movimientos en este dispositivo mientras se sincronizan.' : 'Los movimientos pendientes ya están sincronizados.'}>
        <span aria-hidden="true" />{syncCopy}
      </span>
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
          <span className="quick-entry-field-label quick-entry-amount-label">
            <span>MONTO · {settings.currency}</span>
            <button className={`quick-entry-voice-button${voiceListening ? ' is-listening' : ''}`} type="button" onClick={startVoiceEntry} disabled={!SpeechRecognition} aria-pressed={voiceListening} title={SpeechRecognition ? 'Dicta empresa, monto, gasto o cálculo; por ejemplo «servicio de Uber de 12» o «12 más 5 en Rappi»' : 'El dictado por voz no está disponible en este navegador'}>
              <Mic size={14} /><span>{voiceListening ? 'Escuchando…' : 'Dictar'}</span>
            </button>
          </span>
          <span className="quick-entry-amount-input"><span>{settings.currency}</span><input ref={amountInputRef} id="quick-entry-amount" type="text" inputMode={mobileKeypadEnabled ? 'none' : 'decimal'} enterKeyHint="done" autoComplete="off" maxLength={17} placeholder="0,00" value={amount} onChange={(event) => changeAmount(event.target.value)} aria-label="Monto del movimiento" aria-controls={keypadId} aria-expanded={keypadOpen} onFocus={() => { if (mobileKeypadEnabled) setKeypadOpen(true); }} onClick={() => { if (mobileKeypadEnabled) setKeypadOpen(true); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); formRef.current?.requestSubmit(); } }} /><span className="quick-entry-amount-preview">{amount ? amount.replace('.', ',') : 'Listo para anotar'}</span></span>
        </label>
        <button className={`quick-entry-plus-button${type === 'expense' ? ' is-expense' : ''}`} type="submit" aria-label={`Guardar ${type === 'income' ? 'ingreso' : 'gasto'} en ${activePlatform?.name || 'empresa'}`} title="Guardar movimiento" style={accentStyle}><Plus size={22} /><span>Guardar</span></button>
      </div>

      {frequentAmounts.length > 0 && <div className="quick-entry-frequent">
        <span className="quick-entry-field-label">MONTOS FRECUENTES · {activePlatform?.name || 'CANAL ACTIVO'}</span>
        <div className="quick-entry-frequent-chips" role="group" aria-label={`Montos frecuentes para ${type === 'income' ? 'ingresos' : 'gastos'} en ${activePlatform?.name || 'el canal activo'}`}>
          {frequentAmounts.map((frequentAmount) => <button type="button" key={frequentAmount.toFixed(2)} className="quick-entry-frequent-chip" onClick={() => changeAmount(String(frequentAmount).replace('.', ','))} aria-label={`Usar monto ${readableAmount(frequentAmount, settings.currency)}`} title="Rellenar monto; todavía debes confirmar el registro">{readableAmount(frequentAmount, settings.currency)}</button>)}
        </div>
      </div>}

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
        currency={settings.currency}
        accentColor={accentColor}
      />
    </form>
  </section>;
}
