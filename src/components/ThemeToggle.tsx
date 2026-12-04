import { Moon, Sun } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { data, toggleTheme } = useFinance();
  const dark = data.theme === 'dark';
  const action = dark ? 'Modo Día (Claro)' : 'Modo Noche (Oscuro)';
  return (
    <button className={`icon-button theme-toggle ${className}`} type="button" onClick={toggleTheme} aria-label={`Cambiar a ${action}`} title={`Cambiar a ${action}`}>
      {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
      <span className="theme-toggle-label">{dark ? 'Día' : 'Noche'}</span>
    </button>
  );
}
