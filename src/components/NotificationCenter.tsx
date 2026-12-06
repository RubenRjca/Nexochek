import { useEffect, useRef, useState } from 'react';
import { Bell, CircleCheck, X } from 'lucide-react';
import { useBackDismissal } from '../context/BackButtonContext';

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useBackDismissal(open, () => setOpen(false), 45);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissEscape);
    };
  }, [open]);

  return <div className="topbar-notifications" ref={rootRef}>
    <button
      className={`notifications-trigger${open ? ' is-open' : ''}`}
      type="button"
      aria-label={open ? 'Cerrar notificaciones' : 'Abrir notificaciones'}
      aria-expanded={open}
      aria-controls="nexochek-notification-panel"
      title="Novedades y avisos generales"
      onClick={() => setOpen((value) => !value)}
    >
      <Bell size={16} aria-hidden="true" />
    </button>
    {open && <section className="notifications-popover" id="nexochek-notification-panel" role="dialog" aria-label="Novedades y avisos generales">
      <header className="notifications-popover-header">
        <span className="notifications-header-icon"><Bell size={16} aria-hidden="true" /></span>
        <div><strong>Novedades</strong><span>Avisos del sistema y comunicados para todos.</span></div>
        <button className="icon-button" type="button" aria-label="Cerrar notificaciones" onClick={() => setOpen(false)}><X size={15} /></button>
      </header>
      <div className="notifications-list">
        <div className="notifications-empty" role="status">
          <span className="notifications-empty-icon"><CircleCheck size={18} aria-hidden="true" /></span>
          <strong>Todo al día</strong>
          <p>Aquí aparecerán las novedades, avisos al cliente y comunicados generales publicados para todos los usuarios.</p>
        </div>
      </div>
      <footer className="notifications-popover-footer">
        <span>Solo publicaciones generales dirigidas a todos los usuarios</span>
      </footer>
    </section>}
  </div>;
}
