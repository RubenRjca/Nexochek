import { useEffect, useRef, useState } from 'react';
import { Bell, Check, GripVertical, RefreshCcw, Target, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBackDismissal } from '../context/BackButtonContext';

const announcements = [
  {
    id: 'today-order',
    title: 'Personaliza tu vista de Hoy',
    description: 'Mantén pulsada el asa discreta para reordenar los bloques. También puedes usar las flechas arriba y abajo del teclado.',
    icon: GripVertical,
  },
  {
    id: 'goal-cycle',
    title: 'Metas vinculadas',
    description: 'La meta diaria y la del ciclo semanal se ajustan entre sí según los días configurados; el ciclo inicia con 7 días.',
    icon: Target,
  },
  {
    id: 'local-rate',
    title: 'Tasa local al día',
    description: 'La referencia oficial se consulta a diario y queda guardada en este dispositivo para conservarla si falla la conexión.',
    icon: RefreshCcw,
  },
] as const;

function readHiddenNotifications(key: string) {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? [...new Set(parsed.filter((value): value is string => typeof value === 'string' && announcements.some((item) => item.id === value)))] : [];
  } catch {
    return [];
  }
}

export function NotificationCenter() {
  const { user } = useAuth();
  const storageKey = `nexochek.notifications.v1.${user?.id || 'anonymous'}`;
  const [open, setOpen] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const activeCount = announcements.length - hiddenIds.length;

  useBackDismissal(open, () => setOpen(false), 45);

  useEffect(() => {
    setHiddenIds(readHiddenNotifications(storageKey));
    setLoadedKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (loadedKey !== storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(hiddenIds)); }
    catch { /* Notification choices remain available for the current session. */ }
  }, [hiddenIds, loadedKey, storageKey]);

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

  const toggleAnnouncement = (id: string) => {
    setHiddenIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  return <div className="topbar-notifications" ref={rootRef}>
    <button
      className={`notifications-trigger${open ? ' is-open' : ''}`}
      type="button"
      aria-label={open ? 'Cerrar notificaciones' : 'Abrir notificaciones'}
      aria-expanded={open}
      aria-controls="nexochek-notification-panel"
      title="Notificaciones y novedades"
      onClick={() => setOpen((value) => !value)}
    >
      <Bell size={16} aria-hidden="true" />
      {activeCount > 0 && <span className="notifications-unread-dot" aria-label={`${activeCount} avisos activos`} />}
    </button>
    {open && <section className="notifications-popover" id="nexochek-notification-panel" role="dialog" aria-label="Centro de notificaciones">
      <header className="notifications-popover-header">
        <span className="notifications-header-icon"><Bell size={16} /></span>
        <div><strong>Novedades</strong><span>Activa los avisos que quieras conservar.</span></div>
        <button className="icon-button" type="button" aria-label="Cerrar notificaciones" onClick={() => setOpen(false)}><X size={15} /></button>
      </header>
      <div className="notifications-list">
        {announcements.map(({ id, title, description, icon: Icon }) => {
          const enabled = !hiddenIds.includes(id);
          return <article className={`notification-card${enabled ? '' : ' is-muted'}`} key={id}>
            <span className="notification-card-icon"><Icon size={15} /></span>
            <div className="notification-card-copy"><strong>{title}</strong><p>{description}</p></div>
            <button
              className={`notification-toggle${enabled ? ' is-on' : ''}`}
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={`${enabled ? 'Desactivar' : 'Activar'} aviso: ${title}`}
              onClick={() => toggleAnnouncement(id)}
            ><span /></button>
          </article>;
        })}
      </div>
      <footer className="notifications-popover-footer">
        <span><Check size={12} /> {activeCount} de {announcements.length} avisos activos</span>
        <span>Preferencias en este dispositivo</span>
      </footer>
    </section>}
  </div>;
}
