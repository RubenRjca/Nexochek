import { ArrowDownLeft, ArrowUpRight, Banknote, CreditCard, MoreHorizontal, Package, Trash2, WalletCards } from 'lucide-react';
import type { Movement, UserSettings } from '../types';
import { formatMoney, formatTime } from '../lib/format';

const paymentLabels = { cash: 'Efectivo', transfer: 'Transferencia', digital: 'Digital', delivery: 'Encomienda' };
const paymentIcons = { cash: Banknote, transfer: WalletCards, digital: CreditCard, delivery: Package };

export function MovementList({ movements, settings, onRemove, limit }: { movements: Movement[]; settings: UserSettings; onRemove?: (id: string) => void; limit?: number }) {
  const visible = limit ? movements.slice(0, limit) : movements;
  if (!visible.length) return <div className="empty-state"><div className="empty-icon"><MoreHorizontal size={21} /></div><strong>Tu próxima actividad empieza aquí</strong><p>Registra un ingreso o gasto para ver tu jornada tomar forma.</p></div>;
  return (
    <div className="movement-list">
      {visible.map((movement) => {
        const platform = settings.platforms.find((item) => item.id === movement.platformId);
        const isIncome = movement.type === 'income';
        const PaymentIcon = paymentIcons[movement.paymentMethod];
        return <article className="movement-row" key={movement.id}>
          <div className={`movement-icon${isIncome ? ' is-income' : ' is-expense'}`} style={isIncome && platform ? { background: `${platform.color}18`, color: platform.color } : undefined}>{isIncome ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</div>
          <div className="movement-copy"><div className="movement-title-row"><strong>{isIncome ? (movement.note || platform?.name || 'Ingreso') : movement.category || movement.note || 'Gasto'}</strong><span className="movement-time">{formatTime(movement.createdAt)}</span></div><div className="movement-meta"><span className="platform-dot" style={{ backgroundColor: platform?.color || '#97a2b7' }} />{platform?.name || 'Particular'}<span className="meta-separator">·</span><PaymentIcon size={12} />{paymentLabels[movement.paymentMethod]}{movement.km ? <><span className="meta-separator">·</span>{movement.km.toLocaleString('es', { maximumFractionDigits: 1 })} km</> : null}</div></div>
          <div className={`movement-amount${isIncome ? ' positive' : ''}`}>{isIncome ? '+' : '−'}{formatMoney(movement.amount + (isIncome ? movement.tip : 0), settings.currency)}</div>
          {onRemove && !movement.id.startsWith('sample-') && <button className="movement-delete" type="button" aria-label="Eliminar movimiento" title="Eliminar movimiento" onClick={() => onRemove(movement.id)}><Trash2 size={14} /></button>}
        </article>;
      })}
    </div>
  );
}
