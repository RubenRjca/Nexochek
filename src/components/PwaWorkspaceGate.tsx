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
    document.title = 'Abre Nexochek en la app | Nexochek';
    return () => { document.title = previousTitle; };
  }, [isStandalone]);

  if (isStandalone) return <Outlet />;

  return <div className="pwa-workspace-gate">
    <header className="pwa-workspace-header"><Brand /><Link to="/" className="pwa-workspace-back"><ArrowLeft size={15} /> Sitio público</Link></header>
    <main className="pwa-workspace-card">
      <span className="pwa-workspace-icon">{wasInstalled ? <Smartphone size={26} /> : <Download size={26} />}</span>
      <span className="eyebrow eyebrow-on-light">NEXOCHEK · ESPACIO PRIVADO</span>
      <h1>{wasInstalled ? 'Abre Nexochek desde su icono.' : 'Instala Nexochek para continuar.'}</h1>
      <p className="pwa-workspace-lead">{user
        ? 'Tu cuenta está lista. Para proteger tus registros y mantener separada la web pública, el tablero operativo solo se abre desde la app independiente.'
        : 'El tablero, el historial y las herramientas operativas solo se abren desde la app independiente instalada en tu dispositivo.'}</p>
      <div className="pwa-workspace-notice"><ShieldCheck size={17} /><span>{wasInstalled
        ? 'En esta pestaña no podemos forzar el salto a la app. Toca el icono Nexochek de tu pantalla de inicio o lista de aplicaciones.'
        : 'Nexochek se instala gratis desde el navegador; no necesitas Play Store ni una contraseña de otros servicios.'}</span></div>
      <PwaInstallButton className="button button-primary button-large full-width" label="Instalar Nexochek" openLabel="Abrir Nexochek" />
      {!user && <Link className="pwa-workspace-login" to="/login">Ya tengo cuenta <ArrowRight size={15} /></Link>}
      <p className="pwa-workspace-foot"><ShieldCheck size={14} /> Sin rastreo GPS continuo. En una cuenta conectada, los cambios pendientes se sincronizan al recuperar conexión.</p>
    </main>
    <footer className="pwa-workspace-footer">© {new Date().getFullYear()} Nexochek · Tu camino, tus números.</footer>
  </div>;
}
