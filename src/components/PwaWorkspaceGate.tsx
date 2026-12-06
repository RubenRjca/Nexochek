import { useEffect } from 'react';
import { ArrowLeft, ArrowRight, Download, ShieldCheck, Smartphone } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { Brand } from './Brand';
import { PwaInstallButton } from './PwaInstallButton';
import { useAuth } from '../context/AuthContext';
import { usePwa } from '../context/PwaContext';

export function PwaWorkspaceGate() {
  const { isStandalone, wasInstalled } = usePwa();
  const { user } = useAuth();

  useEffect(() => {
    if (isStandalone) return;
    const previousTitle = document.title;
    document.title = 'Abre NexoCheck en la app | NexoCheck';
    return () => { document.title = previousTitle; };
  }, [isStandalone]);

  if (isStandalone) return <Outlet />;

  return <div className="pwa-workspace-gate">
    <header className="pwa-workspace-header"><Brand /><Link to="/" className="pwa-workspace-back"><ArrowLeft size={15} /> Sitio público</Link></header>
    <main className="pwa-workspace-card">
      <span className="pwa-workspace-icon">{wasInstalled ? <Smartphone size={26} /> : <Download size={26} />}</span>
      <span className="eyebrow eyebrow-on-light">NEXOCHECK · ESPACIO PRIVADO</span>
      <h1>{wasInstalled ? 'Abre NexoCheck en tu espacio privado.' : 'Instala NexoCheck para continuar.'}</h1>
      <p className="pwa-workspace-lead">{user
        ? 'Tu cuenta está lista. Al continuar, iremos a tu espacio privado e intentaremos abrir la app si ya está instalada.'
        : 'El tablero, el historial y las herramientas operativas se abren desde el espacio privado de NexoCheck en tu dispositivo.'}</p>
      <div className="pwa-workspace-notice"><ShieldCheck size={17} /><span>{wasInstalled
        ? 'Usa «Abrir NexoCheck» para intentar entrar directamente. Si el navegador no cambia a la app, puedes abrirla desde su icono.'
        : 'NexoCheck se instala gratis desde el navegador; no necesitas Play Store ni una contraseña de otros servicios.'}</span></div>
      <PwaInstallButton className="button button-primary button-large full-width" label="Instalar NexoCheck" openLabel="Abrir NexoCheck" />
      {!user && <Link className="pwa-workspace-login" to="/login">Ya tengo cuenta <ArrowRight size={15} /></Link>}
      <p className="pwa-workspace-foot"><ShieldCheck size={14} /> Sin rastreo GPS continuo. En una cuenta conectada, los cambios pendientes se sincronizan al recuperar conexión.</p>
    </main>
    <footer className="pwa-workspace-footer">© {new Date().getFullYear()} NexoCheck · Tu camino, tus números.</footer>
  </div>;
}
