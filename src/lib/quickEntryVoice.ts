import type { MovementType, PaymentMethod, UserSettings } from '../types';
import { paymentOptions } from './paymentMethods';

export interface QuickVoicePlatformChoice {
  platformId: string;
  name: string;
}

export interface QuickVoicePlatformSelection {
  platformId: string;
  start: number;
  end: number;
  remainingText: string;
}

export interface ParsedQuickVoiceEntry {
  amount?: number;
  type: MovementType;
  platformId?: string;
  platformChoices?: QuickVoicePlatformChoice[];
  category?: string;
  note?: string;
  tip?: number;
  km?: number;
  encomienda?: boolean;
  paymentMethod?: PaymentMethod;
  calculation?: string;
}

interface TextSpan {
  start: number;
  end: number;
}

interface Token extends TextSpan {
  text: string;
}

interface NumberPart extends TextSpan {
  value: number;
}

interface NumberCandidate extends TextSpan {
  value: number;
  operands: NumberPart[];
  operators: ArithmeticOperator[];
  calculation?: string;
}

type ArithmeticOperator = '+' | '-' | '*' | '/';

const MAX_AMOUNT = 99_999_999_999_999.99;
const MAX_KILOMETERS = 99_999_999.99;

const NUMBER_WORDS: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiuno: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500,
  seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900,
  mil: 1_000, millon: 1_000_000, millones: 1_000_000,
};

const GENERIC_PLATFORM_WORDS = new Set(['moto', 'motos', 'rides', 'ride', 'delivery', 'eats', 'food', 'linea', 'local', 'urbano', 'urbanos']);
const EXPENSE_TERMS = /\b(?:gasto|gastos|gaste|gastado|me\s+gaste|se\s+me\s+(?:fueron|fue)|pague|pagar|pagaste|compre|comprar|compra|costo|gas|gasolina|combustible|peaje|mantenimiento|aceite|repuesto|comida|almuerzo|alimentacion|estacionamiento|taller)\b/;
const INCOME_TERMS = /\b(?:ingreso|ingresos|ingrese|ingresa|cobre|cobro|cobrado|recibi|recibo|gane|ganancia|servicio|servicios|viaje|carrera|encomienda|envio|delivery)\b/;
const TIP_TAG = /\b(?:propina|tip)\b/g;
const KM_TAG = /\b(?:km|kms|kilometro|kilometros)\b/g;

function normalizeText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
}

function normalizeWords(value: string) {
  return normalizeText(value).replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function phrasePattern(value: string) {
  const words = normalizeWords(value).split(' ').filter(Boolean);
  if (!words.length) return null;
  return words.map(escapeRegExp).join('[^a-z0-9]+');
}

function findPhrase(text: string, phrase: string): TextSpan | undefined {
  const pattern = phrasePattern(phrase);
  if (!pattern) return undefined;
  const match = new RegExp(`(^|[^a-z0-9])(${pattern})(?=$|[^a-z0-9])`, 'i').exec(text);
  if (!match || match.index === undefined) return undefined;
  const start = match.index + match[1].length;
  return { start, end: start + match[2].length };
}

interface PlatformMatch extends TextSpan {
  platformId?: string;
  options?: QuickVoicePlatformChoice[];
  score: number;
}

function platformNameVariants(name: string) {
  const camelCaseExpanded = name.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 $2');
  return [...new Set([name, camelCaseExpanded])];
}

function findPlatformMatch(text: string, settings: UserSettings): PlatformMatch | undefined {
  const exactMatches = settings.platforms.flatMap((platform) => platformNameVariants(platform.name).flatMap((name) => {
    const span = findPhrase(text, name);
    return span ? [{ ...span, platformId: platform.id, name: platform.name, score: normalizeWords(name).length }] : [];
  })).sort((a, b) => a.start - b.start || b.score - a.score || b.end - a.end);

  if (exactMatches.length) {
    const earliestStart = exactMatches[0].start;
    const earliestMatches = exactMatches.filter((match) => match.start === earliestStart);
    const bestScore = Math.max(...earliestMatches.map((match) => match.score));
    const bestMatches = earliestMatches.filter((match) => match.score === bestScore);
    const bestIds = [...new Set(bestMatches.map((match) => match.platformId))];
    const bestMatch = bestMatches.sort((a, b) => b.end - a.end)[0];
    if (bestIds.length === 1) return { ...bestMatch, platformId: bestIds[0] };
    return {
      ...bestMatch,
      platformId: undefined,
      options: bestIds.flatMap((id) => {
        const platform = settings.platforms.find((item) => item.id === id);
        return platform ? [{ platformId: platform.id, name: platform.name }] : [];
      }),
    };
  }

  const aliases = settings.platforms.flatMap((platform) => {
    const words = [...new Set(platformNameVariants(platform.name)
      .flatMap((name) => normalizeWords(name).split(' '))
      .filter((word) => word.length > 2 && !GENERIC_PLATFORM_WORDS.has(word)))];
    return words.flatMap((word) => {
      const span = findPhrase(text, word);
      return span ? [{ ...span, platformId: platform.id, name: platform.name, score: word.length }] : [];
    });
  }).sort((a, b) => a.start - b.start || b.score - a.score || b.end - a.end);
  if (!aliases.length) return undefined;

  const bestAlias = aliases[0];
  const bestMatches = aliases.filter((alias) => alias.start === bestAlias.start
    && alias.end === bestAlias.end
    && alias.score === bestAlias.score);
  const bestIds = [...new Set(bestMatches.map((match) => match.platformId))];
  if (bestIds.length === 1) return { ...bestAlias, platformId: bestIds[0] };
  return {
    ...bestAlias,
    platformId: undefined,
    options: bestIds.flatMap((id) => {
      const platform = settings.platforms.find((item) => item.id === id);
      return platform ? [{ platformId: platform.id, name: platform.name }] : [];
    }),
  };
}

function wordForms(word: string) {
  const forms = new Set([word]);
  if (word.endsWith('ies') && word.length > 4) forms.add(`${word.slice(0, -3)}y`);
  if (word.endsWith('s') && word.length > 3) forms.add(word.slice(0, -1));
  if (word.endsWith('es') && word.length > 4) forms.add(word.slice(0, -2));
  return [...forms];
}

export function matchQuickVoicePlatformChoice(
  transcript: string,
  choices: QuickVoicePlatformChoice[],
): QuickVoicePlatformSelection | undefined {
  if (choices.length < 2) return undefined;
  const normalized = normalizeText(transcript.trim());
  if (!normalized) return undefined;

  const matches: Array<QuickVoicePlatformSelection & { score: number }> = [];
  choices.forEach((choice) => {
    platformNameVariants(choice.name).forEach((name) => {
      const span = findPhrase(normalized, name);
      if (span) matches.push({ ...span, platformId: choice.platformId, remainingText: '', score: normalizeWords(name).length + 100 });
    });
  });

  const choiceWords = choices.map((choice) => new Set(platformNameVariants(choice.name)
    .flatMap((name) => normalizeWords(name).split(' '))));
  choices.forEach((choice, choiceIndex) => {
    const uniqueWords = [...choiceWords[choiceIndex]].filter((word) => word.length > 2
      && !choiceWords.some((words, otherIndex) => otherIndex !== choiceIndex && words.has(word)));
    uniqueWords.flatMap(wordForms).forEach((word) => {
      const span = findPhrase(normalized, word);
      if (span) matches.push({ ...span, platformId: choice.platformId, remainingText: '', score: word.length });
    });
  });

  const platformIds = [...new Set(matches.map((match) => match.platformId))];
  if (platformIds.length !== 1) return undefined;
  const bestMatch = matches.filter((match) => match.platformId === platformIds[0])
    .sort((a, b) => b.score - a.score || (b.end - b.start) - (a.end - a.start))[0];
  return {
    platformId: bestMatch.platformId,
    start: bestMatch.start,
    end: bestMatch.end,
    remainingText: `${normalized.slice(0, bestMatch.start)} ${normalized.slice(bestMatch.end)}`.trim(),
  };
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /\d+(?:[.,]\d+)*|[a-z]+|[+*/×÷-]/g;
  for (const match of text.matchAll(pattern)) {
    if (match.index === undefined) continue;
    tokens.push({ text: match[0], start: match.index, end: match.index + match[0].length });
  }
  return tokens;
}

function parseDigits(value: string) {
  const raw = value.replace(/\s/g, '');
  if (/^\d{1,14}(?:[.,]\d{1,2})?$/.test(raw)) return Number(raw.replace(',', '.'));
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(raw)) return Number(raw.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(raw)) return Number(raw.replace(/,/g, ''));
  return null;
}

function parseNumberWords(words: string[]) {
  let total = 0;
  let group = 0;
  for (const word of words) {
    if (word === 'y') continue;
    const value = NUMBER_WORDS[word];
    if (value === undefined) return null;
    if (value === 1_000 || value === 1_000_000) {
      total += (group || 1) * value;
      group = 0;
    } else if (value === 100 && group > 0 && group < 10) {
      group *= value;
    } else {
      group += value;
    }
  }
  const result = total + group;
  return Number.isFinite(result) ? result : null;
}

function readWordInteger(tokens: Token[], index: number) {
  const words: string[] = [];
  let cursor = index;
  while (cursor < tokens.length) {
    const token = tokens[cursor].text;
    if (NUMBER_WORDS[token] !== undefined) {
      words.push(token);
      cursor += 1;
      continue;
    }
    if (token === 'y' && NUMBER_WORDS[tokens[cursor + 1]?.text] !== undefined) {
      words.push(token);
      cursor += 1;
      continue;
    }
    break;
  }
  if (!words.some((word) => word !== 'y')) return null;
  const value = parseNumberWords(words);
  if (value === null) return null;
  return { value, nextIndex: cursor, start: tokens[index].start, end: tokens[cursor - 1].end };
}

function readOperand(tokens: Token[], index: number): NumberPart & { nextIndex: number } | null {
  const token = tokens[index];
  if (!token) return null;
  let part: NumberPart & { nextIndex: number };
  const digitValue = parseDigits(token.text);
  if (digitValue !== null) {
    part = { value: digitValue, start: token.start, end: token.end, nextIndex: index + 1 };
  } else {
    const wordValue = readWordInteger(tokens, index);
    if (!wordValue) return null;
    part = { ...wordValue };
  }

  const decimalConnector = tokens[part.nextIndex]?.text;
  if (decimalConnector !== 'con' && decimalConnector !== 'punto' && decimalConnector !== 'coma') return part;
  const decimalToken = tokens[part.nextIndex + 1];
  if (!decimalToken) return part;
  const decimalDigits = parseDigits(decimalToken.text);
  const decimalWords = decimalDigits === null ? readWordInteger(tokens, part.nextIndex + 1) : null;
  const fraction = decimalDigits ?? decimalWords?.value;
  if (fraction === undefined || fraction === null || fraction < 0) return part;

  const fractionText = decimalDigits !== null ? decimalToken.text.replace(/\D/g, '') : String(Math.trunc(fraction));
  const decimalPlaces = decimalConnector === 'con' ? 2 : Math.min(2, Math.max(1, fractionText.length));
  const divisor = 10 ** decimalPlaces;
  const end = decimalWords?.end ?? decimalToken.end;
  const nextIndex = decimalWords?.nextIndex ?? part.nextIndex + 2;
  return { value: part.value + fraction / divisor, start: part.start, end, nextIndex };
}

function readOperator(tokens: Token[], index: number) {
  const token = tokens[index]?.text;
  if (token === '+' || token === 'mas') return { operator: '+' as const, nextIndex: index + 1 };
  if (token === '-' || token === 'menos') return { operator: '-' as const, nextIndex: index + 1 };
  if (token === '*' || token === '×' || token === 'x' || token === 'por' || token === 'veces') return { operator: '*' as const, nextIndex: index + 1 };
  if (token === '/' || token === '÷' || token === 'entre') return { operator: '/' as const, nextIndex: index + 1 };
  if (token === 'dividido') {
    const next = tokens[index + 1]?.text;
    return { operator: '/' as const, nextIndex: next === 'por' || next === 'entre' ? index + 2 : index + 1 };
  }
  if (token === 'multiplicado') {
    return { operator: '*' as const, nextIndex: tokens[index + 1]?.text === 'por' ? index + 2 : index + 1 };
  }
  return null;
}

function evaluateExpression(operands: NumberPart[], operators: ArithmeticOperator[]) {
  if (!operands.length || operators.length !== operands.length - 1) return null;
  const values: number[] = [operands[0].value];
  const reducedOperators: ArithmeticOperator[] = [];
  for (let index = 0; index < operators.length; index += 1) {
    const operator = operators[index];
    const right = operands[index + 1].value;
    if (operator === '*' || operator === '/') {
      const left = values.pop();
      if (left === undefined || (operator === '/' && right === 0)) return null;
      values.push(operator === '*' ? left * right : left / right);
    } else {
      values.push(right);
      reducedOperators.push(operator);
    }
  }
  let result = values[0];
  for (let index = 0; index < reducedOperators.length; index += 1) {
    result = reducedOperators[index] === '+' ? result + values[index + 1] : result - values[index + 1];
  }
  return Number.isFinite(result) ? Math.round((result + Number.EPSILON) * 100) / 100 : null;
}

function readNumberCandidate(tokens: Token[], index: number, text: string): NumberCandidate | null {
  const first = readOperand(tokens, index);
  if (!first) return null;
  const operands: NumberPart[] = [{ value: first.value, start: first.start, end: first.end }];
  const operators: ArithmeticOperator[] = [];
  let cursor = first.nextIndex;
  while (cursor < tokens.length) {
    const operator = readOperator(tokens, cursor);
    if (!operator) break;
    const next = readOperand(tokens, operator.nextIndex);
    if (!next) break;
    operators.push(operator.operator);
    operands.push({ value: next.value, start: next.start, end: next.end });
    cursor = next.nextIndex;
  }
  const value = operators.length ? evaluateExpression(operands, operators) : first.value;
  if (value === null) return null;
  const start = operands[0].start;
  const end = operands[operands.length - 1].end;
  return {
    value,
    start,
    end,
    operands,
    operators,
    calculation: operators.length ? text.slice(start, end).trim() : undefined,
  };
}

function collectNumberCandidates(text: string, excluded?: TextSpan) {
  const tokens = tokenize(text);
  const candidates: NumberCandidate[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    if (excluded && tokens[index].start < excluded.end && tokens[index].end > excluded.start) continue;
    const candidate = readNumberCandidate(tokens, index, text);
    if (!candidate || candidate.start < 0 || candidate.end > text.length) continue;
    if (excluded && candidate.start < excluded.end && candidate.end > excluded.start) continue;
    candidates.push(candidate);
  }
  return candidates.filter((candidate, index) => !candidates.some((other, otherIndex) => otherIndex < index
    && other.start <= candidate.start
    && other.end >= candidate.end
    && (other.start < candidate.start || other.end > candidate.end)));

}

function findTaggedNumber(candidates: NumberCandidate[], text: string, tag: RegExp) {
  const atoms = new Map<string, NumberPart>();
  candidates.forEach((candidate) => candidate.operands.forEach((part) => atoms.set(`${part.start}:${part.end}`, part)));
  const atomList = [...atoms.values()];
  const tags = [...text.matchAll(new RegExp(tag.source, tag.flags.replace('g', '') + 'g'))];
  let best: { part: NumberPart; distance: number } | undefined;
  tags.forEach((match) => {
    if (match.index === undefined) return;
    const tagStart = match.index;
    const tagEnd = tagStart + match[0].length;
    atomList.forEach((part) => {
      const distance = part.end <= tagStart
        ? tagStart - part.end
        : part.start >= tagEnd
          ? part.start - tagEnd
          : 0;
      if (distance > 24) return;
      if (!best || distance < best.distance || (distance === best.distance && part.start > best.part.start)) best = { part, distance };
    });
  });
  return best?.part;
}

function rangesOverlap(first: TextSpan, second: TextSpan) {
  return first.start < second.end && first.end > second.start;
}

function findPaymentMethod(text: string, settings: UserSettings, platformSpan?: TextSpan) {
  const aliases: Partial<Record<PaymentMethod, string[]>> = {
    cash: ['efectivo', 'cash'],
    transfer: ['transferencia', 'transfer', 'transferencia bancaria'],
    mobile_payment: ['pago movil', 'pago movil'],
    zelle: ['zelle'],
    binance: ['binance'],
    zinli: ['zinli'],
    nequi: ['nequi'],
    daviplata: ['daviplata'],
    transfiya_breb: ['transfiya', 'bre b', 'breb'],
    yape: ['yape'],
    plin: ['plin'],
    card_pos: ['tarjeta', 'pos'],
    digital: ['digital'],
    delivery: ['encomienda'],
  };
  const matches = paymentOptions(settings.country).flatMap((method) => {
    const methodAliases = [...new Set([method.label, method.id.replace(/_/g, ' '), ...(aliases[method.id] || [])])];
    return methodAliases.flatMap((alias) => {
      const span = findPhrase(text, alias);
      if (!span || (platformSpan && rangesOverlap(span, platformSpan))) return [];
      return [{ ...span, id: method.id, score: normalizeWords(alias).length }];
    });
  });
  return matches.sort((a, b) => b.score - a.score || a.start - b.start)[0];
}

function removeRanges(text: string, ranges: TextSpan[]) {
  const sorted = ranges
    .filter((range) => range.start >= 0 && range.end > range.start && range.start < text.length)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let result = '';
  let cursor = 0;
  sorted.forEach((range) => {
    if (range.start < cursor) return;
    result += `${text.slice(cursor, range.start)} `;
    cursor = range.end;
  });
  return `${result}${text.slice(cursor)}`;
}

function buildNote(text: string, candidates: NumberCandidate[], platformSpan?: TextSpan, paymentSpan?: TextSpan) {
  const numberRanges = new Map<string, TextSpan>();
  candidates.forEach((candidate) => {
    candidate.operands.forEach((part) => numberRanges.set(`${part.start}:${part.end}`, part));
    if (candidate.operators.length) numberRanges.set(`${candidate.start}:${candidate.end}`, candidate);
  });
  let note = removeRanges(text, [
    ...numberRanges.values(),
    ...(platformSpan ? [platformSpan] : []),
    ...(paymentSpan ? [paymentSpan] : []),
  ]);
  note = note
    .replace(/\b(?:por favor|registra|registrar|registre|anota|anotar|agrega|agregar|apunta|apuntar|empresa|compania|plataforma|canal|selecciona|seleccionar|elige|elijo|usa|usar|quiero|cambia|cambiar|cambio|guarda|guardar|guarde|monto|ingreso|ingresos|ingrese|ingresa|gasto|gastos|gaste|gastado|me\s+gaste|se\s+me\s+(?:fueron|fue)|pague|pagar|pagaste|pagaron|pagan|pago|cobre|cobro|cobrado|recibi|recibo|gane|ganancia|costo|compre|comprar|compra|servicio|servicios|en|de|del|la|el|para|con|mas|menos|por|entre|dividido|multiplicado|veces|efectivo|transferencia|transfer|cash|pago|movil|encomienda|envio|delivery|propina|tip|km|kms|kilometro|kilometros|calcula|calcular|pesos?|bolivares?|soles?|dolares?|usd|cop|pen|ves|bs|zelle|binance|zinli|nequi|daviplata|transfiya|breb|yape|plin|tarjeta|pos|viaje|viajes|carrera|carreras|entrega|entregas|recorri|recorrer|recorrido|recorrio|maneje|manejar|conduje|conducir)\b/g, ' ')
    .replace(/\b(?:gasolina|combustible|gas|peaje|toll|estacionamiento|comida|almuerzo|alimentacion|mantenimiento|aceite|repuesto|taller|otro)\b/g, ' ')
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:y\s*)+|(?:\s*y)+$/g, '')
    .trim();
  return note || undefined;
}

export function parseQuickVoiceEntry(
  transcript: string,
  settings: UserSettings,
  _fallbackPlatformId: string,
  fallbackType: MovementType = 'income',
): ParsedQuickVoiceEntry | null {
  const normalized = normalizeText(transcript.trim());
  if (!normalized) return null;

  const platformMatch = findPlatformMatch(normalized, settings);
  const numberCandidates = collectNumberCandidates(normalized, platformMatch);
  const allParts = numberCandidates.flatMap((candidate) => candidate.operands);
  const uniqueAtoms = new Map<string, NumberPart>();
  allParts.forEach((part) => uniqueAtoms.set(`${part.start}:${part.end}`, part));
  const atoms = [...uniqueAtoms.values()];
  const tipPart = findTaggedNumber(numberCandidates, normalized, TIP_TAG);
  const kmPart = findTaggedNumber(numberCandidates, normalized, KM_TAG);
  const isTip = (part: NumberPart) => Boolean(tipPart && part.start === tipPart.start && part.end === tipPart.end);
  const isKm = (part: NumberPart) => Boolean(kmPart && part.start === kmPart.start && part.end === kmPart.end);

  let amount: number | undefined;
  let calculation: string | undefined;
  const expressions = numberCandidates.filter((candidate) => candidate.operators.length > 0).sort((a, b) => a.start - b.start);
  for (const expression of expressions) {
    const tipIndex = expression.operands.findIndex(isTip);
    const kmIndex = expression.operands.findIndex(isKm);
    const taggedIndex = tipIndex >= 0 ? tipIndex : kmIndex;
    if (taggedIndex === expression.operands.length - 1 && taggedIndex > 0 && expression.operators[taggedIndex - 1] === '+') {
      const baseOperands = expression.operands.slice(0, taggedIndex);
      const baseOperators = expression.operators.slice(0, taggedIndex - 1);
      const baseAmount = evaluateExpression(baseOperands, baseOperators);
      if (baseAmount !== null && baseAmount > 0 && baseAmount <= MAX_AMOUNT) {
        amount = baseAmount;
        calculation = baseOperands.length > 1 ? expression.calculation : undefined;
        break;
      }
    }
    if (tipIndex < 0 && kmIndex < 0 && expression.value > 0 && expression.value <= MAX_AMOUNT) {
      amount = expression.value;
      calculation = expression.calculation;
      break;
    }
  }

  if (amount === undefined) {
    const expressionAtomKeys = new Set(expressions.flatMap((expression) => expression.operands.map((part) => `${part.start}:${part.end}`)));
    const mainAtom = atoms.find((part) => !expressionAtomKeys.has(`${part.start}:${part.end}`)
      && !isTip(part)
      && !isKm(part)
      && part.value > 0
      && part.value <= MAX_AMOUNT);
    if (mainAtom) amount = mainAtom.value;
  }

  const tip = tipPart?.value !== undefined && tipPart.value >= 0 && tipPart.value <= MAX_AMOUNT
    ? tipPart.value
    : undefined;
  const km = kmPart?.value !== undefined && kmPart.value >= 0 && kmPart.value <= MAX_KILOMETERS
    ? kmPart.value
    : undefined;
  const paymentMatch = findPaymentMethod(normalized, settings, platformMatch);
  const withoutPlatform = platformMatch
    ? `${normalized.slice(0, platformMatch.start)} ${normalized.slice(platformMatch.end)}`
    : normalized;
  const isExpense = EXPENSE_TERMS.test(withoutPlatform);
  const isIncome = !isExpense && (INCOME_TERMS.test(withoutPlatform) || Boolean(tipPart));
  const type: MovementType = isExpense ? 'expense' : isIncome ? 'income' : fallbackType;
  const encomienda = type === 'income' && /\b(?:encomienda|envio|delivery)\b/.test(withoutPlatform);
  let category: string | undefined;
  if (type === 'expense') {
    if (/\b(?:gasolina|combustible|gas)\b/.test(withoutPlatform)) category = 'Combustible';
    else if (/\b(?:peaje|toll|estacionamiento)\b/.test(withoutPlatform)) category = 'Peaje';
    else if (/\b(?:comida|almuerzo|alimentacion)\b/.test(withoutPlatform)) category = 'Alimentación';
    else if (/\b(?:mantenimiento|aceite|repuesto|taller)\b/.test(withoutPlatform)) category = 'Mantenimiento';
    else category = 'Otro';
  }

  const note = buildNote(normalized, numberCandidates, platformMatch, paymentMatch);
  if (amount === undefined && !platformMatch && !category && !tip && !km && !encomienda && !paymentMatch && !note) return null;

  return {
    amount,
    type,
    platformId: platformMatch?.platformId,
    platformChoices: platformMatch?.options,
    category,
    note,
    tip,
    km,
    encomienda,
    paymentMethod: paymentMatch?.id,
    calculation,
  };
}
