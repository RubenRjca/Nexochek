import { useState } from 'react';
import { ArrowRight, Download, MonitorDown, Share, Smartphone, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePwa } from '../context/PwaContext';

function platformGuide(installed: boolean) {
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (installed) {
    return {
      title: 'Abre Nexochek desde tu pantalla de inicio',
      steps: ['Cierra o minimiza esta pestaña del navegador.', 'Busca el icono Nexochek en la pantalla de inicio o en la lista de aplicaciones.', 'Tócalo para entrar al espacio operativo independiente.'],
      note: 'Por seguridad, un sitio web no puede forzar la apertura de otra app. Si no ves el icono, vuelve a instalarla desde este navegador.',
    };
  }
  if (/iPhone|iPad|iPod/i.test(agent)) {
    return {
      title: 'Instala Nexochek en tu iPhone',
      steps: ['Abre esta página en Safari.', 'Toca Compartir en la barra inferior.', 'Elige “Añadir a pantalla de inicio” y confirma.'],
      note: 'En iOS, la instalación de una PWA se completa desde el menú Compartir de Safari.',
    };
  }
  if (/Android/i.test(agent)) {
    return {
      title: 'Instala Nexochek en Android',
      steps: ['Abre esta página en Chrome.', 'Toca el menú ⋮ y elige “Instalar app” o “Añadir a pantalla de inicio”.', 'Confirma la instalación; el icono abrirá Nexochek en modo independiente.'],
      note: 'Si no aparece la opción, actualiza la página y vuelve a intentarlo desde Chrome.',
    };
  }
  return {
    title: 'Instala Nexochek en tu dispositivo',
    steps: ['En Chrome o Edge, abre el menú del navegador.', 'Elige “Instalar Nexochek” o usa el icono de instalación de la barra de direcciones.', 'Confirma para abrir Nexochek en una ventana independiente.'],
    note: 'La disponibilidad de instalación depende del navegador y del dispositivo.',
  };
}

export function PwaInstallButton({
  className = 'button button-primary',
  label = 'Instalar Nexochek',
  openLabel = 'Abrir Nexochek',
}: {
  className?: string;
  label?: string;
  openLabel?: string;
}) {
  const { isStandalone, wasInstalled, promptInstall } = usePwa();
  const [showGuide, setShowGuide] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const guide = platformGuide(wasInstalled);

  if (isStandalone) {
    return <Link className={className} to="/app"><Smartphone size={17} />{openLabel}<ArrowRight size={16} /></Link>;
  }

  const activate = async () => {
    if (wasInstalled) {
      setShowGuide(true);
      return;
    }
    const result = await promptInstall();
    if (result === 'accepted') setAccepted(true);
    else setShowGuide(true);
  };

  return <>
    <button className={className} type="button" disabled={accepted && !wasInstalled} onClick={() => { void activate(); }}>
      {wasInstalled || accepted ? <Smartphone size={17} /> : <Download size={17} />}
      {wasInstalled ? openLabel : accepted ? 'Instalación iniciada' : label}
      {(!accepted || wasInstalled) && <ArrowRight size={16} />}
    </button>
    {showGuide && <div className="modal-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowGuide(false); }}>
      <section className="modal-card pwa-guide-card" role="dialog" aria-modal="true" aria-labelledby="pwa-guide-title">
        <div className="modal-heading">
          <div><span className="eyebrow">NEXOCHEK · APP INSTALABLE</span><h2 id="pwa-guide-title">{guide.title}</h2></div>
          <button className="icon-button" type="button" aria-label="Cerrar" onClick={() => setShowGuide(false)}><X size={18} /></button>
        </div>
        <div className="pwa-guide-steps">{guide.steps.map((step, index) => <div className="pwa-guide-step" key={step}><span>{index + 1}</span><p>{step}</p></div>)}</div>
        <p className="pwa-guide-note"><Share size={15} />{guide.note}</p>
        {wasInstalled
          ? <button className="button button-soft full-width" type="button" onClick={() => setShowGuide(false)}>Entendido</button>
          : <Link className="button button-soft full-width" to="/registro" onClick={() => setShowGuide(false)}><MonitorDown size={16} />Crear cuenta gratis<ArrowRight size={15} /></Link>}
      </section>
    </div>}
  </>;
}
