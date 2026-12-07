import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useBackDismissal } from '../context/BackButtonContext';

export function Modal({ title, eyebrow, children, onClose, size = 'regular' }: { title: string; eyebrow?: string; children: ReactNode; onClose: () => void; size?: 'regular' | 'wide' }) {
  useBackDismissal(true, onClose, 80);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);
  return (
    <div className="modal-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={`modal-card${size === 'wide' ? ' modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-heading">
          <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2 id="modal-title">{title}</h2></div>
          <button className="icon-button" type="button" aria-label="Cerrar" onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}
