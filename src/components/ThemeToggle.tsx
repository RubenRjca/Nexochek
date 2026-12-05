import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useOptionalFinance } from '../context/FinanceContext';

type ThemeMode = 'light' | 'dark';
const PUBLIC_THEME_KEY = 'nexochek.public-theme.v1';

function readPublicTheme(): ThemeMode {
  try { return localStorage.getItem(PUBLIC_THEME_KEY) === 'light' ? 'light' : 'dark'; }
  catch { return 'dark'; }
}

function applyPublicTheme(theme: ThemeMode) {
  document.documentElement.dataset.theme = theme;
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColor) themeColor.content = theme === 'dark' ? '#0d1322' : '#f5f6fa';
  try { localStorage.setItem(PUBLIC_THEME_KEY, theme); } catch { /* Keep the selected theme for this page session. */ }
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const finance = useOptionalFinance();
  const [publicTheme, setPublicTheme] = useState<ThemeMode>(readPublicTheme);
  const dark = finance ? finance.data.theme === 'dark' : publicTheme === 'dark';
  const nextMode = dark ? 'claro' : 'oscuro';

  useEffect(() => {
    if (!finance) applyPublicTheme(publicTheme);
  }, [finance, publicTheme]);

  const toggleTheme = () => {
    if (finance) {
      finance.toggleTheme();
      return;
    }
    const next = publicTheme === 'light' ? 'dark' : 'light';
    setPublicTheme(next);
    applyPublicTheme(next);
  };

  return (
    <button className={`icon-button theme-toggle ${className}`} type="button" onClick={toggleTheme} aria-pressed={dark} aria-label={`Tema ${dark ? 'oscuro' : 'claro'} activo. Cambiar a modo ${nextMode}`} title={`Tema ${dark ? 'oscuro' : 'claro'} · cambiar a ${nextMode}`}>
      {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
      <span className="theme-toggle-label">{dark ? 'Claro' : 'Oscuro'}</span>
    </button>
  );
}
