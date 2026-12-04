import { useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, Bike, Check, Clock3, Fuel, MapPin } from 'lucide-react';
import type { MovementType, PaymentMethod, UserSettings } from '../types';
import { Modal } from './Modal';
import { formatMoney } from '../lib/format';

const categories = ['Combustible', 'Alimentación', 'Peajes', 'Mantenimiento', 'Cuota', 'Otro'];
const methods: { id: PaymentMethod; label: string }[] = [
  { id: 'cash', label: 'Efectivo' },
  { id: 'transfer', label: 'Transferencia' },
  { id: 'digital', label: 'Digital' },
  { id: 'delivery', label: 'Encomienda' },
];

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

export function MovementForm({ onClose, onSave, settings, initialType = 'income' }: { onClose: () => void; onSave: (draft: MovementDraft) => void; settings: UserSettings; initialType?: MovementType }) {
  const [type, setType] = useState<MovementType>(initialType);
  const [amount, setAmount] = useState('');
  const [tip, setTip] = useState('');
  const [platformId, setPlatformId] = useState(settings.platforms[0]?.id || 'particular');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [category, setCategory] = useState(categories[0]);
  const [km, setKm] = useState('');
  const [note, setNote] = useState('');
  const [time, setTime] = useState(() => {
    const date = new Date();
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const numericAmount = Number(amount.replace(',', '.'));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || /[.,]\d{3,}/.test(amount.trim())) {
      setError('Ingresa un monto positivo con máximo dos decimales.');
      return;
    }
    const numericTip = Number(tip.replace(',', '.')) || 0;
    const numericKm = Number(km.replace(',', '.')) || 0;
    if (numericTip < 0 || numericKm < 0 || /[.,]\d{3,}/.test(tip.trim()) || /[.,]\d{3,}/.test(km.trim())) {
      setError('La propina y los kilómetros no pueden ser negativos ni superar dos decimales.');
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
      createdAt: time ? new Date(time).toISOString() : new Date().toISOString(),
    });
    onClose();
  };

  return (
    <Modal title="Registrar movimiento" eyebrow="Tu jornada, al día" onClose={onClose}>
      <form className="movement-form" onSubmit={submit}>
        <div className="segmented-control" role="tablist" aria-label="Tipo de movimiento">
          <button type="button" role="tab" aria-selected={type === 'income'} className={type === 'income' ? 'active income-tab' : ''} onClick={() => setType('income')}><ArrowDownLeft size={16} /> Ingreso</button>
          <button type="button" role="tab" aria-selected={type === 'expense'} className={type === 'expense' ? 'active expense-tab' : ''} onClick={() => setType('expense')}><ArrowUpRight size={16} /> Gasto</button>
        </div>
        <div className="amount-field">
          <label htmlFor="movement-amount">{type === 'income' ? '¿Cuánto cobraste?' : '¿Cuánto gastaste?'}</label>
          <div className="amount-input-wrap"><span className="amount-currency">{settings.currency}</span><input id="movement-amount" inputMode="decimal" placeholder="0,00" value={amount} onChange={(event) => { setAmount(event.target.value); setError(''); }} autoFocus /><span className="amount-preview">{formatMoney(Number(amount.replace(',', '.')) || 0, settings.currency)}</span></div>
        </div>
        {type === 'income' ? (
          <div className="form-grid two-cols">
            <div className="field-group"><label htmlFor="movement-platform">Plataforma / canal</label><select id="movement-platform" value={platformId} onChange={(event) => setPlatformId(event.target.value)}>{settings.platforms.map((platform) => <option key={platform.id} value={platform.id}>{platform.name}</option>)}</select></div>
            <div className="field-group"><label htmlFor="movement-tip">Propina <span className="optional-label">opcional</span></label><input id="movement-tip" inputMode="decimal" placeholder="0" value={tip} onChange={(event) => setTip(event.target.value)} /></div>
          </div>
        ) : (
          <div className="field-group"><label htmlFor="movement-category">Tipo de gasto</label><select id="movement-category" value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></div>
        )}
        <div className="form-grid two-cols">
          <div className="field-group"><label htmlFor="movement-method">Forma de pago</label><select id="movement-method" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>{methods.map((method) => <option key={method.id} value={method.id}>{method.label}</option>)}</select></div>
          <div className="field-group"><label htmlFor="movement-km">Kilómetros <span className="optional-label">opcional</span></label><div className="input-icon-wrap"><MapPin size={16} /><input id="movement-km" inputMode="decimal" placeholder="0 km" value={km} onChange={(event) => setKm(event.target.value)} /></div></div>
        </div>
        <div className="form-grid two-cols">
          <div className="field-group"><label htmlFor="movement-note">Nota rápida <span className="optional-label">opcional</span></label><div className="input-icon-wrap"><Bike size={16} /><input id="movement-note" placeholder="Ej. Viaje al centro" value={note} onChange={(event) => setNote(event.target.value)} /></div></div>
          <div className="field-group"><label htmlFor="movement-time">Hora</label><div className="input-icon-wrap"><Clock3 size={16} /><input id="movement-time" type="datetime-local" value={time} onChange={(event) => setTime(event.target.value)} /></div></div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-footer"><p><Fuel size={15} /> Lo podrás editar desde Historial.</p><button className="button button-primary" type="submit"><Check size={17} /> Guardar movimiento</button></div>
      </form>
    </Modal>
  );
}
