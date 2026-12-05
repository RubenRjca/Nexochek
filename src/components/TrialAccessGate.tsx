import { useState } from 'react';
import { ArrowLeft, CreditCard, LogOut, RefreshCw, ShieldAlert, TimerReset } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand } from './Brand';
import { useAuth } from '../context/AuthContext';

export function TrialAccessGate({ error }: { error?: string }) {
  const { user, trial, trialError, refreshTrial, signOut } = useAuth();
  const [retrying, setRetrying] = useState(false);
  const blockedByDevice = trial?.status === 'used';
  const expired = trial?.status === 'expired';
  const validationFailure = Boolean(error || trialError);
  const sourceExpiry = trial?.expiresAt ? new Intl.DateTimeFormat('es', { dateStyle: 'long' }).format(new Date(trial.expiresAt)) : '';

  const retry = async () => {
    setRetrying(true);
    await refreshTrial();
    setRetrying(false);
  };

  const leave = async () => {
    await signOut();
    // Replace the protected route after clearing credentials; Back must not restore this gate.
    window.location.replace('/login');
  };

  return <div className="trial-gate-page">
    <header className="trial-gate-header"><Brand /><span><ShieldAlert size={14} /> Acceso privado de Nexochek</span></header>
    <main className="trial-gate-card">
      <div className="trial-gate-icon">{validationFailure ? <RefreshCw size={24} /> : <TimerReset size={24} />}</div>
      <span className="eyebrow eyebrow-on-light">{validationFailure ? 'VERIFICACIÓN DE ACCESO' : 'TU ESPACIO OPERATIVO'}</span>
      <h1>{validationFailure ? 'No pudimos validar tu acceso.' : blockedByDevice ? 'La prueba gratis de este dispositivo ya fue utilizada.' : expired ? 'Tu mes gratis terminó.' : 'Tu acceso requiere un Pase Pago.'}</h1>
      <p>{validationFailure
        ? 'No abrimos el panel hasta confirmar de forma segura tu estado de prueba. Reintenta cuando tengas conexión; tus registros seguirán protegidos.'
        : 'Para continuar usando el panel privado, activa un Pase Pago. Tu cuenta y los datos guardados permanecen asociados a tu usuario.'}</p>
      {!validationFailure && trial?.startedElsewhere && <div className="trial-gate-notice trial-source-device-notice"><TimerReset size={17} /><span>Este acceso comparte una prueba iniciada antes con otra cuenta o instalación. Su vencimiento original fue {sourceExpiry || 'fijado por el servidor'}; cambiar de equipo o de cuenta no reinicia el periodo.</span></div>}
      {!validationFailure && <div className="trial-gate-notice"><CreditCard size={17} /><span>Elige un Pase y el método de pago disponible para tu país. Nexochek solo lo activa después de recibir una confirmación validada en el servidor.</span></div>}
      {validationFailure && (error || trialError) && <p className="trial-gate-error" role="alert">{error || trialError}</p>}
      <div className="trial-gate-actions">
        {validationFailure ? <button className="button button-primary button-large" type="button" onClick={() => { void retry(); }} disabled={retrying}><RefreshCw size={16} />{retrying ? 'Verificando…' : 'Reintentar validación'}</button> : <Link className="button button-primary button-large" to="/app/activate"><CreditCard size={16} />Activar Pase Pago</Link>}
        {validationFailure && user && <Link className="button button-primary button-large" to="/app/activate"><CreditCard size={16} />Ir a Activar Pase</Link>}
        <Link className="button button-soft button-large" to="/"><ArrowLeft size={15} />Volver al sitio público</Link>
        {user && <button className="trial-signout" type="button" onClick={() => { void leave(); }}><LogOut size={14} />Cerrar sesión</button>}
      </div>
      <small>La elegibilidad de prueba se valida en Supabase. Si crees que se trata de un error, contacta al equipo de Nexochek antes de crear otra cuenta.</small>
    </main>
  </div>;
}
