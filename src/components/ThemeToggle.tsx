import { Moon, Sun } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { data, toggleTheme } = useFinance();
  const dark = data.theme === 'dark';
  return (
    <button className={`icon-button theme-toggle ${className}`} type="button" onClick={toggleTheme} aria-label={dark ? 'Activar tema claro' : 'Activar tema oscuro'} title={dark ? 'Tema claro' : 'Tema oscuro'}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
