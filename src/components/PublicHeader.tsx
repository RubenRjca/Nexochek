import { useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand } from './Brand';

const links = [
  { label: 'Cómo funciona', href: '#como-funciona' },
  { label: 'Beneficios', href: '#beneficios' },
  { label: 'Comparativa', href: '#comparativa' },
  { label: 'Países', href: '#paises' },
  { label: 'Planes', href: '#planes' },
];

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="public-header">
      <div className="public-header-inner">
        <Brand onClick={() => setOpen(false)} />
        <nav className={`public-nav${open ? ' is-open' : ''}`} aria-label="Navegación pública">
          {links.map((link) => <a key={link.href} href={link.href} onClick={() => setOpen(false)}>{link.label}</a>)}
          <div className="mobile-nav-actions">
            <Link className="button button-ghost button-small" to="/login" onClick={() => setOpen(false)}>Iniciar sesión</Link>
            <Link className="button button-soft button-small" to="/registro" onClick={() => setOpen(false)}>Registrarse</Link>
            <Link className="button button-primary button-small" to="/login?next=/app" onClick={() => setOpen(false)}>Entrar a la App <ArrowUpRight size={15} /></Link>
          </div>
        </nav>
        <div className="public-actions">
          <Link className="header-login" to="/login">Iniciar sesión</Link>
          <Link className="header-login header-register" to="/registro">Registrarse</Link>
          <Link className="button button-primary button-small" to="/login?next=/app">Entrar a la App <ArrowUpRight size={15} /></Link>
        </div>
        <button className="mobile-menu-button" type="button" aria-label={open ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
      </div>
    </header>
  );
}
