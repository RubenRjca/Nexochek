import { ArrowDownLeft, ArrowUpRight, Banknote, CreditCard, MoreHorizontal, Package, Pencil, Trash2, WalletCards } from 'lucide-react';
import type { Movement, PaymentMethod, UserSettings } from '../types';
import { paymentMethodLabel } from '../lib/paymentMethods';
import { formatMoney, formatTime, movementAmountInSettings } from '../lib/format';

const paymentIcons: Record<PaymentMethod, typeof Banknote> = {
  cash: Banknote,
  transfer: WalletCards,
  digital: CreditCard,
  delivery: Package,
  mobile_payment: WalletCards,
  zelle: CreditCard,
  binance: CreditCard,
  zinli: CreditCard,
  nequi: WalletCards,
  daviplata: WalletCards,
  transfiya_breb: WalletCards,
  yape: WalletCards,
  plin: WalletCards,
  card_pos: CreditCard,
};

export function MovementList({ movements, settings, onRemove, onEdit, limit }: {
  movements: Movement[];
  settings: UserSettings;
  onRemove?: (id: string) => void;
  onEdit?: (movement: Movement) => void;
  limit?: number;
}) {
  const visible = limit ? movements.slice(0, limit) : movements;
  if (!visible.length) return <div className="empty-state"><div className="empty-icon"><MoreHorizontal size={21} /></div><strong>Tu próxima actividad empieza aquí</strong><p>Registra un ingreso o gasto para ver tu jornada tomar forma.</p></div>;
  return (
    <div className="movement-list">
      {visible.map((movement) => {
        const platform = settings.platforms.find((item) => item.id === movement.platformId);
        const isIncome = movement.type === 'income';
        const PaymentIcon = paymentIcons[movement.paymentMethod] || CreditCard;
        const originalTotal = movement.amount + (isIncome ? movement.tip : 0);
        const displayedTotal = movementAmountInSettings(movement, originalTotal, settings);
        const description = [movement.category, movement.note].filter(Boolean).join(' · ') || (isIncome ? 'Ingreso registrado' : 'Gasto registrado');
        return <article className="movement-row" key={movement.id}>
          <div className={`movement-icon${isIncome ? ' is-income' : ' is-expense'}`} style={isIncome && platform ? { background: `${platform.color}18`, color: platform.color } : undefined}>{isIncome ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</div>
          <div className="movement-copy">
            <div className="movement-title-row"><strong>{platform?.name || (movement.platformId === 'viajes' ? 'Viajes' : movement.platformId === 'delivery' ? 'Delivery' : movement.platformId === 'particular' ? 'Particular' : movement.platformId)}</strong><span className="movement-time">{formatTime(movement.createdAt)}</span></div>
            <span className="movement-description" title={description}>{description}</span>
            <div className="movement-meta"><PaymentIcon size={12} />{paymentMethodLabel(movement.paymentMethod, settings.country)}{movement.km ? <><span className="meta-separator">·</span>{movement.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</> : null}</div>
          </div>
          <div className={`movement-amount${isIncome ? ' positive' : ''}`} title={movement.currency !== settings.currency ? `${formatMoney(originalTotal, movement.currency)} original` : undefined}><span>{isIncome ? '+' : '−'}{formatMoney(displayedTotal, settings.currency)}</span>{movement.currency !== settings.currency && <small>{formatMoney(originalTotal, movement.currency)} original</small>}</div>
          {(onEdit || onRemove) && <div className="movement-actions">
            {onEdit && <button className="movement-action" type="button" aria-label="Editar movimiento" title="Editar movimiento" onClick={() => onEdit(movement)}><Pencil size={14} /></button>}
            {onRemove && <button className="movement-action movement-delete" type="button" aria-label="Eliminar movimiento" title="Eliminar movimiento" onClick={() => { if (window.confirm('¿Eliminar este movimiento? Esta acción no se puede deshacer.')) onRemove(movement.id); }}><Trash2 size={14} /></button>}
          </div>}
        </article>;
      })}
    </div>
  );
}
