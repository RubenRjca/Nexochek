import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand } from './Brand';
import { ThemeToggle } from './ThemeToggle';

const links = [
  { label: 'Funciones', href: '#beneficios' },
  { label: 'Cómo funciona', href: '#como-funciona' },
  { label: 'Comparativa', href: '#comparativa' },
  { label: 'Paquetes', href: '#planes' },
  { label: 'Reseñas', href: '#resenas' },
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
            <Link className="button button-primary button-small" to="/registro" onClick={() => setOpen(false)}>Registrarse</Link>
          </div>
        </nav>
        <div className="public-actions">
          <Link className="header-login" to="/login">Iniciar sesión</Link>
          <Link className="header-login header-register" to="/registro">Registrarse</Link>
        </div>
        <ThemeToggle className="theme-toggle--public" />
        <button className="mobile-menu-button" type="button" aria-label={open ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
      </div>
    </header>
  );
}
