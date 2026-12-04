import { ChevronDown, ChevronUp, Delete } from 'lucide-react';
import { useState, type CSSProperties } from 'react';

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

export function NumericKeypad({
  value,
  onChange,
  onEnter,
  companyName,
  accentColor,
}: {
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  companyName: string;
  accentColor: string;
}) {
  const [visible, setVisible] = useState(true);
  const style = { '--keypad-accent': accentColor } as CSSProperties;

  return <section className="numeric-keypad" style={style} aria-label={`Teclado numérico para ${companyName}`}>
    <div className="numeric-keypad-toolbar">
      <span>TECLADO NUMÉRICO</span>
      <button className="numeric-keypad-tool" type="button" aria-label="Borrar último dígito" title="Borrar último dígito" onClick={() => onChange(value.slice(0, -1))}><Delete size={17} /></button>
      <button className="numeric-keypad-tool keypad-visibility-toggle" type="button" aria-expanded={visible} onClick={() => setVisible((current) => !current)}>
        {visible ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        <span>{visible ? 'Ocultar teclado' : 'Mostrar teclado'}</span>
      </button>
    </div>
    {visible && <div className="numeric-keypad-grid" role="group" aria-label="Dígitos del monto">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '.'].map((key) => <button
        className={`numeric-keypad-key${key === 'C' ? ' keypad-clear-key' : ''}`}
        type="button"
        key={key}
        aria-label={key === 'C' ? 'Limpiar monto' : key === '.' ? 'Punto decimal' : `Escribir ${key}`}
        onClick={() => onChange(key === 'C' ? '' : nextAmount(value, key))}
      >{key === 'C' ? 'C' : key}</button>)}
    </div>}
    <button className="numeric-keypad-enter" type="button" onClick={onEnter} aria-label={`Guardar movimiento para ${companyName}`}>
      <span aria-hidden="true">↵</span>
      <strong>{companyName}</strong>
    </button>
  </section>;
}
