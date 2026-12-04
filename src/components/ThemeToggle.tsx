import { Moon, Sun } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { data, toggleTheme } = useFinance();
  const dark = data.theme === 'dark';
  const nextMode = dark ? 'claro' : 'oscuro';
  return (
    <button className={`icon-button theme-toggle ${className}`} type="button" onClick={toggleTheme} aria-pressed={dark} aria-label={`Tema ${dark ? 'oscuro' : 'claro'} activo. Cambiar a modo ${nextMode}`} title={`Tema ${dark ? 'oscuro' : 'claro'} · cambiar a ${nextMode}`}>
      {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
      <span className="theme-toggle-label">{dark ? 'Claro' : 'Oscuro'}</span>
    </button>
  );
}
