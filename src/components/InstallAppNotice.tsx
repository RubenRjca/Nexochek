import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { PwaInstallButton } from './PwaInstallButton';
import { usePwa } from '../context/PwaContext';

export function InstallAppNotice() {
  const { isStandalone, wasInstalled } = usePwa();
  const [dismissed, setDismissed] = useState(false);
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (!isMobile || isStandalone || dismissed) return null;

  return <aside className="install-app-notice" aria-label={wasInstalled ? 'Abrir Nexochek' : 'Instalar Nexochek'}>
    <span className="install-app-icon">{wasInstalled ? <Smartphone size={17} /> : <Download size={17} />}</span>
    <div className="install-app-copy"><strong>{wasInstalled ? 'Nexochek ya está instalada' : 'Mejor en tu pantalla de inicio'}</strong><span>{wasInstalled ? 'Toca «Abrir Nexochek» para ir directamente a tu espacio privado.' : 'Instala Nexochek para abrir tu espacio operativo como una app independiente.'}</span></div>
    <PwaInstallButton className="button button-primary button-small" label="Instalar Nexochek" openLabel="Abrir Nexochek" />
    <button className="install-app-dismiss" type="button" aria-label="Cerrar invitación de instalación" onClick={() => setDismissed(true)}><X size={15} /></button>
  </aside>;
}
