import { createPortal } from 'react-dom';
import { ChevronDown, Delete } from 'lucide-react';
import type { PointerEvent } from 'react';
import type { CSSProperties } from 'react';

function nextAmount(value: string, key: string) {
  const normalized = value.replace(',', '.');
  if (key === '.') {
    if (normalized.includes('.')) return normalized;
    return normalized ? `${normalized}.` : '0.';
  }

  const decimalIndex = normalized.indexOf('.');
  if (decimalIndex >= 0 && normalized.length - decimalIndex - 1 >= 2) return normalized;
  const wholeDigits = (decimalIndex < 0 ? normalized : normalized.slice(0, decimalIndex)).replace(/\D/g, '');
  if (decimalIndex < 0 && wholeDigits.length >= 14) return normalized;
  return `${normalized}${key}`;
}

function keepPointerFocus(event: PointerEvent<HTMLButtonElement>) {
  // Keep focus on the amount input so mobile browsers do not scroll the page
  // every time a keypad key is tapped. Keyboard users can still tab normally.
  event.preventDefault();
}

export function NumericKeypad({
  id,
  open,
  value,
  onChange,
  onEnter,
  onClose,
  companyName,
  accentColor,
}: {
  id: string;
  open: boolean;
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  onClose: () => void;
  companyName: string;
  accentColor: string;
}) {
  if (!open || typeof document === 'undefined') return null;

  const style = { '--keypad-accent': accentColor } as CSSProperties;
  const keypad = <>
    <div className="numeric-keypad-backdrop" data-numeric-keypad aria-hidden="true" onClick={onClose} />
    <section id={id} className="numeric-keypad numeric-keypad-overlay" style={style} role="dialog" aria-label={`Teclado numérico para ${companyName}`} data-numeric-keypad>
      <span className="numeric-keypad-grabber" aria-hidden="true" />
      <div className="numeric-keypad-toolbar">
        <span>TECLADO NUMÉRICO</span>
        <button className="numeric-keypad-tool" type="button" aria-label="Borrar último dígito" title="Borrar último dígito" onPointerDown={keepPointerFocus} onClick={() => onChange(value.slice(0, -1))}>
          <Delete size={17} />
        </button>
        <button className="numeric-keypad-tool keypad-visibility-toggle" type="button" aria-label="Ocultar teclado" title="Ocultar teclado" onClick={onClose}>
          <ChevronDown size={16} />
          <span>Ocultar teclado</span>
        </button>
      </div>
      <div className="numeric-keypad-grid" role="group" aria-label="Dígitos del monto">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '.'].map((key) => <button
          className={`numeric-keypad-key${key === 'C' ? ' keypad-clear-key' : ''}`}
          type="button"
          key={key}
          aria-label={key === 'C' ? 'Limpiar monto' : key === '.' ? 'Punto decimal' : `Escribir ${key}`}
          onPointerDown={keepPointerFocus}
          onClick={() => onChange(key === 'C' ? '' : nextAmount(value, key))}
        >{key === 'C' ? 'C' : key}</button>)}
      </div>
      <button className="numeric-keypad-enter" type="button" onClick={onEnter} aria-label={`Guardar movimiento para ${companyName}`}>
        <span aria-hidden="true">↵</span>
        <strong>{companyName}</strong>
      </button>
    </section>
  </>;

  return createPortal(keypad, document.body);
}
