import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, Bike, Check, Clock3, Fuel, MapPin } from 'lucide-react';
import type { Movement, MovementType, PaymentMethod, UserSettings } from '../types';
import { useMobileKeypad } from '../hooks/useMobileKeypad';
import { Modal } from './Modal';
import { NumericKeypad } from './NumericKeypad';
import { paymentMethodLabel, paymentOptions } from '../lib/paymentMethods';
import { formatMoney, movementAmountInSettings } from '../lib/format';

const categories = ['Combustible', 'Alimentación', 'Peajes', 'Mantenimiento', 'Cuota', 'Otro'];

export type MovementDraft = {
  type: MovementType;
  amount: number;
  tip?: number;
  platformId: string;
  paymentMethod: PaymentMethod;
  category?: string;
  km?: number;
  note?: string;
  createdAt?: string;
};

function toLocalDateTime(value?: string) {
  const date = value ? new Date(value) : new Date();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function MovementForm({
  onClose,
  onSave,
  settings,
  initialType = 'income',
  initialPlatformId,
  initialMovement,
}: {
  onClose: () => void;
  onSave: (draft: MovementDraft) => void;
  settings: UserSettings;
  initialType?: MovementType;
  initialPlatformId?: string;
  initialMovement?: Movement;
}) {
  const [type, setType] = useState<MovementType>(initialMovement?.type || initialType);
  const [amount, setAmount] = useState(() => initialMovement ? String(Number(movementAmountInSettings(initialMovement, initialMovement.amount, settings).toFixed(2))) : '');
  const [tip, setTip] = useState(() => initialMovement?.tip ? String(Number(movementAmountInSettings(initialMovement, initialMovement.tip, settings).toFixed(2))) : '');
  const [platformId, setPlatformId] = useState(initialMovement?.platformId || initialPlatformId || settings.platforms[0]?.id || 'particular');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(initialMovement?.paymentMethod || 'cash');
  const [category, setCategory] = useState(initialMovement?.category || categories[0]);
  const [km, setKm] = useState(initialMovement?.km ? String(initialMovement.km) : '');
  const [note, setNote] = useState(initialMovement?.note || '');
  const [time, setTime] = useState(() => toLocalDateTime(initialMovement?.createdAt));
  const [error, setError] = useState('');
  const [keypadOpen, setKeypadOpen] = useState(false);
  const mobileKeypadEnabled = useMobileKeypad();
  const formRef = useRef<HTMLFormElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const keypadId = useId();
  useEffect(() => {
    if (!mobileKeypadEnabled) setKeypadOpen(false);
  }, [mobileKeypadEnabled]);
  const selectedPlatform = settings.platforms.find((platform) => platform.id === platformId);
  const methods = paymentOptions(settings.country);
  const availableMethods = methods.some((method) => method.id === paymentMethod)
    ? methods
    : [...methods, { id: paymentMethod, label: paymentMethodLabel(paymentMethod, settings.country) }];
  const hasPlatform = settings.platforms.some((platform) => platform.id === platformId);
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

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const normalizedAmount = amount.trim().replace(',', '.');
    const numericAmount = Number(normalizedAmount);
    const amountPattern = /^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/;
    if (!amountPattern.test(normalizedAmount) || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 99999999999999.99) {
      setError('Ingresa un monto positivo de hasta 14 cifras y máximo dos decimales.');
      return;
    }
    const normalizedTip = tip.trim().replace(',', '.');
    const numericTip = type === 'income' ? Number(normalizedTip) || 0 : 0;
    const normalizedKm = km.trim().replace(',', '.');
    const numericKm = Number(normalizedKm) || 0;
    const validTip = type !== 'income' || !normalizedTip || amountPattern.test(normalizedTip);
    const validKm = !normalizedKm || /^(?:\d{1,8}(?:\.\d{1,2})?|\.\d{1,2})$/.test(normalizedKm);
    if (!validTip || !validKm || !Number.isFinite(numericTip) || numericTip < 0 || numericTip > 99999999999999.99 || !Number.isFinite(numericKm) || numericKm < 0 || numericKm > 99999999.99) {
      setError('La propina o los kilómetros exceden el rango permitido o tienen más de dos decimales.');
      return;
    }
    const selectedTime = time ? new Date(time) : new Date();
    if (!Number.isFinite(selectedTime.getTime()) || selectedTime.getTime() > Date.now() + 5 * 60_000) {
      setError('La fecha del movimiento no puede estar en el futuro.');
      return;
    }
    onSave({
      type,
      amount: numericAmount,
      tip: numericTip,
      platformId,
      paymentMethod,
      category: type === 'expense' ? category : undefined,
      km: numericKm || undefined,
      note: note.trim() || undefined,
      createdAt: time ? selectedTime.toISOString() : new Date().toISOString(),
    });
    closeKeypad();
    onClose();
  };

  return (
    <Modal title={initialMovement ? 'Editar movimiento' : 'Registrar movimiento'} eyebrow={initialMovement ? 'Actualiza tu registro' : 'Tu jornada, al día'} onClose={onClose}>
      <form ref={formRef} className="movement-form" onSubmit={submit} onPointerDownCapture={dismissKeypadForOtherControl}>
        <div className="segmented-control" role="tablist" aria-label="Tipo de movimiento">
          <button type="button" role="tab" aria-selected={type === 'income'} className={type === 'income' ? 'active income-tab' : ''} onClick={() => setType('income')}><ArrowDownLeft size={16} /> Ingreso</button>
          <button type="button" role="tab" aria-selected={type === 'expense'} className={type === 'expense' ? 'active expense-tab' : ''} onClick={() => setType('expense')}><ArrowUpRight size={16} /> Gasto</button>
        </div>
        <div className="amount-field">
          <label htmlFor="movement-amount">{type === 'income' ? '¿Cuánto cobraste?' : '¿Cuánto gastaste?'}</label>
          <div className="amount-input-wrap"><span className="amount-currency">{settings.currency}</span><input ref={amountInputRef} id="movement-amount" type="text" inputMode={mobileKeypadEnabled ? 'none' : 'decimal'} autoComplete="off" enterKeyHint="done" maxLength={17} placeholder="0,00" value={amount} onChange={(event) => { setAmount(event.target.value); setError(''); }} autoFocus aria-controls={keypadId} aria-expanded={keypadOpen} onFocus={() => { if (mobileKeypadEnabled) setKeypadOpen(true); }} onClick={() => { if (mobileKeypadEnabled) setKeypadOpen(true); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); formRef.current?.requestSubmit(); } }} /><span className="amount-preview">{formatMoney(Number(amount.replace(',', '.')) || 0, settings.currency)}</span></div>
          {initialMovement && initialMovement.currency !== settings.currency && <span className="field-hint">Original: {formatMoney(initialMovement.amount, initialMovement.currency)}. Se muestra convertido a {settings.currency} y al guardar se usará la tasa actual de referencia.</span>}
        </div>
        <NumericKeypad
          id={keypadId}
          open={keypadOpen}
          value={amount}
          onChange={(value) => { setAmount(value); setError(''); }}
          onEnter={() => formRef.current?.requestSubmit()}
          onClose={closeKeypad}
          companyName={selectedPlatform?.name || 'Empresa'}
          companyBadge={selectedPlatform?.badge || 'N'}
          companyLogo={selectedPlatform?.logoData}
          currency={settings.currency}
          accentColor={selectedPlatform?.color || '#7164d8'}
        />
        <div className="form-grid two-cols">
          <div className="field-group"><label htmlFor="movement-platform">Empresa / servicio</label><select id="movement-platform" value={platformId} onChange={(event) => setPlatformId(event.target.value)}>{!hasPlatform && <option value={platformId}>{platformId}</option>}{settings.platforms.map((platform) => <option key={platform.id} value={platform.id}>{platform.name}</option>)}</select></div>
          {type === 'income'
            ? <div className="field-group"><label htmlFor="movement-tip">Propina <span className="optional-label">opcional</span></label><input id="movement-tip" inputMode="decimal" maxLength={17} placeholder="0" value={tip} onChange={(event) => setTip(event.target.value)} /></div>
            : <div className="field-group"><label htmlFor="movement-category">Tipo de gasto</label><select id="movement-category" value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></div>}
        </div>
        <div className="form-grid two-cols">
          <div className="field-group"><label htmlFor="movement-method">Forma de pago</label><select id="movement-method" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>{availableMethods.map((method) => <option key={method.id} value={method.id}>{method.label}</option>)}</select>{settings.country === 'VE' && paymentMethod === 'cash' && <span className="field-hint">El monto usa tu moneda de trabajo ({settings.currency}); puedes elegir VES o USD en Ajustes.</span>}</div>
          <div className="field-group"><label htmlFor="movement-km">Kilómetros <span className="optional-label">opcional</span></label><div className="input-icon-wrap"><MapPin size={16} /><input id="movement-km" inputMode="decimal" maxLength={11} placeholder="0 km" value={km} onChange={(event) => setKm(event.target.value)} /></div></div>
        </div>
        <div className="form-grid two-cols">
          <div className="field-group"><label htmlFor="movement-note">Descripción <span className="optional-label">opcional</span></label><div className="input-icon-wrap"><Bike size={16} /><input id="movement-note" maxLength={1000} placeholder="Ej. Viaje al centro" value={note} onChange={(event) => setNote(event.target.value)} /></div></div>
          <div className="field-group"><label htmlFor="movement-time">Hora</label><div className="input-icon-wrap"><Clock3 size={16} /><input id="movement-time" type="datetime-local" value={time} onChange={(event) => setTime(event.target.value)} /></div></div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-footer"><p><Fuel size={15} /> {initialMovement ? 'Los totales se actualizarán al guardar.' : 'Puedes editarlo o eliminarlo desde tu actividad.'}</p><button className="button button-primary" type="submit"><Check size={17} /> {initialMovement ? 'Guardar cambios' : 'Guardar movimiento'}</button></div>
      </form>
    </Modal>
  );
}
