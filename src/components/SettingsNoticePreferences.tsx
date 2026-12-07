import { useEffect, useState } from 'react';
import { GripVertical, RefreshCcw, Target } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const noticePreferences = [
  {
    id: 'today-order',
    title: 'Personaliza tu vista de hoy',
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

function readHiddenPreferences(storageKey: string) {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(parsed)
      ? [...new Set(parsed.filter((value): value is string => typeof value === 'string' && noticePreferences.some((item) => item.id === value)))]
      : [];
  } catch {
    return [];
  }
}

export function SettingsNoticePreferences() {
  const { user } = useAuth();
  const storageKey = `nexochek.notifications.v1.${user?.id || 'anonymous'}`;
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [loadedKey, setLoadedKey] = useState('');

  useEffect(() => {
    setHiddenIds(readHiddenPreferences(storageKey));
    setLoadedKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (loadedKey !== storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(hiddenIds)); }
    catch { /* The selected preferences remain available for this session. */ }
  }, [hiddenIds, loadedKey, storageKey]);

  const togglePreference = (id: string) => {
    setHiddenIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  return <>
    {noticePreferences.map(({ id, title, description, icon: Icon }) => {
      const enabled = !hiddenIds.includes(id);
      return <div className={`settings-preference-row settings-notice-preference${enabled ? '' : ' is-muted'}`} key={id}>
        <span className="settings-preference-icon"><Icon size={17} /></span>
        <span className="settings-preference-copy"><strong>{title}</strong><small>{description}</small></span>
        <button
          className={`preference-switch${enabled ? ' is-on' : ''}`}
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`${enabled ? 'Desactivar' : 'Activar'} ${title}`}
          onClick={() => togglePreference(id)}
        ><span /></button>
      </div>;
    })}
  </>;
}
