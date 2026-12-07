import { Link } from 'react-router-dom';

export function Brand({ to = '/', compact = false, replace = false, onClick }: { to?: string; compact?: boolean; replace?: boolean; onClick?: () => void }) {
  return (
    <Link className={`brand-lockup protected-copy${compact ? ' brand-compact' : ''}`} to={to} replace={replace} aria-label="NexoCheck, inicio" onClick={onClick}>
      <span className="brand-mark"><img src="/assets/nexochek-mark-512.png" alt="" draggable={false} /></span>
      <span className="brand-wordmark">NexoCheck</span>
    </Link>
  );
}

export function BrandArtwork({ className = '' }: { className?: string }) {
  return <img className={`brand-artwork protected-copy ${className}`} src="/assets/nexochek-logo-tagline.png" alt="NexoCheck — Tu jornada, en números claros" draggable={false} />;
}
