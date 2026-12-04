import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, Bike, Check, ChevronDown, CircleHelp, Clock3, Package, Plus, Settings2, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMobileKeypad } from '../hooks/useMobileKeypad';
import { paymentOptions } from '../lib/paymentMethods';
import type { PaymentMethod, UserSettings } from '../types';
import type { MovementDraft } from './MovementForm';
import { NumericKeypad } from './NumericKeypad';

const expenseCategories = ['Combustible', 'Peaje', 'Alimentación', 'Mantenimiento'];
const SOUND_PREFERENCE_PREFIX = 'nexochek.confirmation-sound.';

function playConfirmationSound() {
  try {
    const AudioContextConstructor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;
    const context = new AudioContextConstructor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime;
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(620, start);
    oscillator.frequency.setValueAtTime(820, start + 0.055);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.028, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.15);
    oscillator.onended = () => { void context.close(); };
  } catch {
    // Audio is only decorative; registration remains successful when playback is unavailable.
  }
}

function paymentChipLabel(label: string, method: PaymentMethod) {
  if (method === 'cash') return 'Efectivo';
  return label.replace(/\s+\([^)]*\)$/, '');
}

export function QuickMovementEntry({
  settings,
  platformId,
  onPlatformChange,
  onSave,
  onOpenDetails,
}: {
  settings: UserSettings;
  platformId: string;
  onPlatformChange: (id: string) => void;
  onSave: (draft: MovementDraft) => unknown;
  onOpenDetails: () => void;
}) {
  const { user } = useAuth();
  const formRef = useRef<HTMLFormElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const keypadId = useId();
  const soundPreferenceKey = `${SOUND_PREFERENCE_PREFIX}${user?.id || 'anonymous'}`;
  const [soundEnabled, setSoundEnabled] = useState(false);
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
  const activePlatform = settings.platforms.find((platform) => platform.id === platformId) || settings.platforms[0];
  const activePlatformId = activePlatform?.id || 'particular';
  const accentColor = activePlatform?.color || '#7164d8';
  const accentStyle = { '--entry-accent': accentColor } as CSSProperties;
  const methods = useMemo(() => paymentOptions(settings.country), [settings.country]);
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
  const openDetails = () => {
    closeKeypad();
    onOpenDetails();
  };

  useEffect(() => {
    try { setSoundEnabled(localStorage.getItem(soundPreferenceKey) === 'enabled'); }
    catch { setSoundEnabled(false); }
  }, [soundPreferenceKey]);

  useEffect(() => {
    if (!mobileKeypadEnabled) setKeypadOpen(false);
  }, [mobileKeypadEnabled]);

  useEffect(() => {
    if (!methods.some((method) => method.id === paymentMethod)) setPaymentMethod('cash');
  }, [methods, paymentMethod]);

  const toggleSound = () => {
    const nextValue = !soundEnabled;
    setSoundEnabled(nextValue);
    try { localStorage.setItem(soundPreferenceKey, nextValue ? 'enabled' : 'muted'); }
    catch { /* The per-device toggle still works for this screen. */ }
  };

  const clearMessages = () => {
    setError('');
    setFeedback('');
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

    if (soundEnabled) playConfirmationSound();
    setAmount('');
    setTip('');
    setTipVisible(false);
    setKm('');
    setNote('');
    setEncomienda(false);
    setError('');
    setFeedback(`${type === 'income' ? 'Ingreso' : 'Gasto'} guardado en ${activePlatform?.name || 'Nexochek'}.`);
  };

  return <section className="panel quick-entry-panel" style={accentStyle} aria-label="Registro rápido por empresa">
    <div className="quick-entry-heading">
      <div>
        <span className="panel-kicker">REGISTRO RÁPIDO</span>
        <h2>Anota un movimiento</h2>
        <p>Elige la empresa, escribe el monto y guarda sin salir de Hoy.</p>
      </div>
      <div className="quick-entry-heading-actions">
        <button className={`quick-entry-sound${soundEnabled ? ' is-enabled' : ''}`} type="button" onClick={toggleSound} aria-pressed={soundEnabled} title={soundEnabled ? 'Desactivar sonido de confirmación' : 'Activar sonido de confirmación'}>
          {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}<span>Sonido {soundEnabled ? 'activo' : 'silenciado'}</span>
        </button>
        <button className="quick-entry-details-button" type="button" onClick={openDetails}><Settings2 size={16} /><span>Más opciones</span></button>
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

      <NumericKeypad id={keypadId} open={keypadOpen} value={amount} onChange={changeAmount} onEnter={() => formRef.current?.requestSubmit()} onClose={closeKeypad} companyName={activePlatform?.name || 'Empresa'} accentColor={accentColor} />
      <div className="quick-entry-form-foot"><span>Se registra con la hora actual y la configuración de moneda de tu cuenta.</span><button type="button" onClick={openDetails}>Fecha y configuración completa <ChevronDown size={14} /></button></div>
    </form>
  </section>;
}
