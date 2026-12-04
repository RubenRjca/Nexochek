import { LockKeyhole, MapPinOff, UserRoundCheck } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';

export function SecuritySeal({ demo = false }: { demo?: boolean }) {
  const secureTransport = typeof window !== 'undefined' && window.isSecureContext;
  const dataLabel = demo
    ? 'Datos locales por usuario · demo'
    : isSupabaseConfigured
      ? 'Datos protegidos por usuario · RLS'
      : 'Datos locales en esta instalación';

  return (
    <div className="security-seal" aria-label={`Seguridad Nexochek: ${secureTransport ? 'conexión cifrada TLS/HTTPS' : 'TLS/HTTPS al desplegar'}, cero rastreo GPS, ${dataLabel}`}>
      <span className="security-seal-item"><LockKeyhole size={14} />{secureTransport ? 'Conexión cifrada TLS/HTTPS' : 'TLS/HTTPS al desplegar'}</span>
      <span className="security-seal-separator" aria-hidden="true">·</span>
      <span className="security-seal-item"><MapPinOff size={14} />Cero rastreo GPS</span>
      <span className="security-seal-separator" aria-hidden="true">·</span>
      <span className="security-seal-item"><UserRoundCheck size={14} />{dataLabel}</span>
    </div>
  );
}
