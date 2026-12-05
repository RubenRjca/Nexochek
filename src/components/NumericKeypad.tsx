import { useEffect, useRef, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Delete, Mic } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useBackDismissal } from '../context/BackButtonContext';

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
  // Keep focus on the amount input so keypad taps do not move the viewport.
  event.preventDefault();
}

function findScrollContainer(element: HTMLElement): HTMLElement | null {
  let parent = element.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const overflowY = window.getComputedStyle(parent).overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight + 2) return parent;
    parent = parent.parentElement;
  }
  return document.scrollingElement as HTMLElement | null;
}

function alignAmountWithKeypad(id: string, sheet: HTMLElement) {
  const input = document.querySelector<HTMLInputElement>(`[aria-controls="${id}"]`);
  if (!input) return;
  const amountField = input.closest<HTMLElement>('.quick-entry-amount-field, .amount-field') || input;
  const container = findScrollContainer(amountField);
  const viewport = window.visualViewport;
  const viewportTop = viewport?.offsetTop || 0;
  const viewportBottom = viewportTop + (viewport?.height || window.innerHeight);
  const containerRect = container && container !== document.scrollingElement
    ? container.getBoundingClientRect()
    : { top: viewportTop, bottom: viewportBottom };
  const visibleTop = Math.max(viewportTop, containerRect.top) + 10;
  const visibleBottom = Math.min(viewportBottom, containerRect.bottom, sheet.getBoundingClientRect().top) - 16;
  const fieldRect = amountField.getBoundingClientRect();
  if (visibleBottom - visibleTop < fieldRect.height) return;

  let delta = 0;
  if (fieldRect.bottom > visibleBottom) delta = fieldRect.bottom - visibleBottom;
  else if (fieldRect.top < visibleTop) delta = fieldRect.top - visibleTop;
  if (Math.abs(delta) < 8) return;

  const scrollOptions: ScrollToOptions = { top: delta, behavior: 'smooth' };
  if (!container || container === document.scrollingElement || container === document.documentElement || container === document.body) {
    window.scrollBy(scrollOptions);
  } else {
    container.scrollBy(scrollOptions);
  }
}

export function NumericKeypad({
  id,
  open,
  value,
  onChange,
  onEnter,
  onClose,
  onVoice,
  voiceAvailable = true,
  voiceListening = false,
  voiceSummary = '',
  companyName,
  companyBadge,
  companyLogo,
  currency,
  accentColor,
}: {
  id: string;
  open: boolean;
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  onClose: () => void;
  onVoice?: () => void;
  voiceAvailable?: boolean;
  voiceListening?: boolean;
  voiceSummary?: string;
  companyName: string;
  companyBadge: string;
  companyLogo?: string;
  currency: string;
  accentColor: string;
}) {
  const keypadRef = useRef<HTMLElement>(null);
  useBackDismissal(open, onClose, 100);

  useEffect(() => {
    if (!open) return;
    let firstFrame = 0;
    let secondFrame = 0;
    const scheduleAlignment = () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(() => {
          if (keypadRef.current) alignAmountWithKeypad(id, keypadRef.current);
        });
      });
    };
    scheduleAlignment();
    window.addEventListener('resize', scheduleAlignment);
    window.visualViewport?.addEventListener('resize', scheduleAlignment);
    return () => {
      window.removeEventListener('resize', scheduleAlignment);
      window.visualViewport?.removeEventListener('resize', scheduleAlignment);
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [id, open]);

  if (!open || typeof document === 'undefined') return null;

  const style = { '--keypad-accent': accentColor } as CSSProperties;
  const displayedAmount = value ? value.replace('.', ',') : '0,00';
  const keypad = <>
    <div className="numeric-keypad-backdrop" aria-hidden="true" data-numeric-keypad />
    <section ref={keypadRef} id={id} className="numeric-keypad numeric-keypad-overlay" style={style} role="dialog" aria-label={`Teclado numérico para ${companyName}`} data-numeric-keypad>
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
      <div className="numeric-keypad-current-amount" aria-label={`Monto actual ${currency} ${displayedAmount}`}>
        <span className="numeric-keypad-current-label">MONTO ACTUAL</span>
        <span className="numeric-keypad-current-value"><small>{currency}</small><strong>{displayedAmount}</strong></span>
      </div>
      {voiceSummary && <div className="numeric-keypad-voice-summary" role="status" aria-live="polite">
        <span>DICTADO · REVISAR ANTES DE GUARDAR</span>
        <strong>{voiceSummary}</strong>
      </div>}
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
      <div className="numeric-keypad-actions">
        <button className="numeric-keypad-enter" type="button" onClick={onEnter} aria-label={`Guardar movimiento para ${companyName}`} title={`Guardar en ${companyName}`}>
          <span className="numeric-keypad-enter-arrow" aria-hidden="true">↵</span>
          <span className="numeric-keypad-enter-mark" aria-hidden="true">{companyLogo ? <img src={companyLogo} alt="" draggable={false} /> : companyBadge || 'N'}</span>
          <strong>{companyName}</strong>
        </button>
        {onVoice && <button
          className={`numeric-keypad-voice${voiceListening ? ' is-listening' : ''}`}
          type="button"
          onClick={onVoice}
          disabled={!voiceAvailable}
          aria-label={!voiceAvailable ? 'Dictado por voz no disponible en este navegador' : voiceListening ? 'Detener dictado por voz' : 'Dictar movimiento por voz'}
          aria-pressed={voiceListening}
          title={!voiceAvailable ? 'Dictado por voz no disponible en este navegador' : voiceListening ? 'Detener dictado' : 'Dictar movimiento por voz'}
        ><Mic size={22} aria-hidden="true" /></button>}
      </div>
    </section>
  </>;

  return createPortal(keypad, document.body);
}
