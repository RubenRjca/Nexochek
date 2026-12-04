import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { PwaInstallButton } from './PwaInstallButton';
import { usePwa } from '../context/PwaContext';

export function InstallAppNotice() {
  const { isStandalone, wasInstalled } = usePwa();
  const [dismissed, setDismissed] = useState(false);
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (!isMobile || isStandalone || wasInstalled || dismissed) return null;

  return <aside className="install-app-notice" aria-label="Instalar Nexochek">
    <span className="install-app-icon"><Download size={17} /></span>
    <div className="install-app-copy"><strong>Mejor en tu pantalla de inicio</strong><span>Instala Nexochek para abrir tu espacio operativo como una app independiente.</span></div>
    <PwaInstallButton className="button button-primary button-small" label="Instalar" openLabel="Abrir" />
    <button className="install-app-dismiss" type="button" aria-label="Cerrar invitación de instalación" onClick={() => setDismissed(true)}><X size={15} /></button>
  </aside>;
}
