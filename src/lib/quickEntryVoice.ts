import type { MovementType, UserSettings } from '../types';

export interface ParsedQuickVoiceEntry {
  amount: number;
  type: MovementType;
  platformId?: string;
  category?: string;
  note?: string;
}

function normalizeText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
}

function normalizeWords(value: string) {
  return normalizeText(value).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function isWordPresent(text: string, word: string) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i').test(text);
}

export function parseQuickVoiceEntry(transcript: string, settings: UserSettings, fallbackPlatformId: string): ParsedQuickVoiceEntry | null {
  const normalized = normalizeText(transcript.trim());
  if (!normalized) return null;
  const amountMatch = normalized.match(/(?:^|\s)(\d{1,14}(?:[.,]\d{1,2})?|\.\d{1,2})(?=\s|$)/);
  if (!amountMatch || amountMatch.index === undefined) return null;

  const rawAmount = amountMatch[1].replace(',', '.');
  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const withoutAmount = `${normalized.slice(0, amountMatch.index)} ${normalized.slice(amountMatch.index + amountMatch[0].length)}`
    .replace(/\b(?:por favor|registra|registrar|anota|anotar|agrega|agregar|apunta|ingreso|ingresa|gasto|gastos|pague|pague|pague|pague|pesos?|bolivares?|soles?|dolares?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const isExpense = /(?:^|\s)(?:gasto|gastos|pague|pague|compre|pague|pagar|gasolina|combustible|peaje|mantenimiento|aceite|repuesto|comida|almuerzo|alimentacion|estacionamiento)(?:$|\s)/.test(normalized);
  const type: MovementType = isExpense ? 'expense' : 'income';
  let category: string | undefined;
  if (type === 'expense') {
    if (/\b(?:gasolina|combustible|gas)\b/.test(withoutAmount)) category = 'Combustible';
    else if (/\b(?:peaje|toll|estacionamiento)\b/.test(withoutAmount)) category = 'Peaje';
    else if (/\b(?:comida|almuerzo|alimentacion)\b/.test(withoutAmount)) category = 'Alimentación';
    else if (/\b(?:mantenimiento|aceite|repuesto)\b/.test(withoutAmount)) category = 'Mantenimiento';
    else category = 'Otro';
  }

  const platformMatch = [...settings.platforms]
    .filter((platform) => platform.id !== 'particular')
    .sort((a, b) => b.name.length - a.name.length)
    .find((platform) => {
      const name = normalizeWords(platform.name.trim());
      if (!name) return false;
      const spoken = normalizeWords(withoutAmount);
      const firstWord = name.split(/\s+/)[0];
      return isWordPresent(spoken, name) || (firstWord.length > 2 && isWordPresent(spoken, firstWord));
    });

  let note = withoutAmount;
  if (platformMatch) {
    const platformWords = normalizeWords(platformMatch.name).split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length);
    platformWords.forEach((word) => {
      note = note.replace(new RegExp(`(?:^|\\s)${word}(?=$|\\s)`, 'gi'), ' ');
    });
    note = note.replace(/\s+/g, ' ').trim();
  }
  if (type === 'expense' && category) {
    const categoryTerms = /\b(?:gasolina|combustible|gas|peaje|toll|estacionamiento|comida|almuerzo|alimentacion|mantenimiento|aceite|repuesto|gasto|gastos|pague|pagar)\b/g;
    note = note.replace(categoryTerms, '').replace(/\s+/g, ' ').trim();
  }
  note = note.replace(/\b(?:efectivo|transferencia|transfer|cash)\b/g, '').replace(/\s+/g, ' ').trim();

  return {
    amount,
    type,
    platformId: platformMatch?.id || fallbackPlatformId,
    category,
    note: note || undefined,
  };
}
