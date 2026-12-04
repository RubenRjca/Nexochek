import { Link } from 'react-router-dom';

export function Brand({ to = '/', compact = false, replace = false, onClick }: { to?: string; compact?: boolean; replace?: boolean; onClick?: () => void }) {
  return (
    <Link className={`brand-lockup protected-copy${compact ? ' brand-compact' : ''}`} to={to} replace={replace} aria-label="Nexochek, inicio" onClick={onClick}>
      <span className="brand-mark"><img src="/assets/nexochek-mark-512.png" alt="" draggable={false} /></span>
      <span className="brand-wordmark"><img src="/assets/nexochek-wordmark.png" alt="" draggable={false} /></span>
    </Link>
  );
}

export function BrandArtwork({ className = '' }: { className?: string }) {
  return <img className={`brand-artwork protected-copy ${className}`} src="/assets/nexochek-logo-tagline.png" alt="Nexochek — Tu centro de control financiero en la calle" draggable={false} />;
}
