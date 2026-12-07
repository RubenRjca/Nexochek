import type { MovementType, PaymentMethod, UserSettings } from '../types';
import { localDateKey, startOfWeek } from './format';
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
  clearNote?: boolean;
  tip?: number;
  km?: number;
  encomienda?: boolean;
  paymentMethod?: PaymentMethod;
  calculation?: string;
}

export interface QuickVoiceDateRange {
  start: Date;
  end: Date;
  label: string;
}

export type QuickVoiceSummaryScope = 'all' | 'income' | 'expense' | 'services' | 'net';

export interface QuickVoiceSummaryIntent {
  type: 'summary';
  dateRange: QuickVoiceDateRange;
  scope: QuickVoiceSummaryScope;
  platformId?: string;
  platformChoices?: QuickVoicePlatformChoice[];
  paymentMethod?: PaymentMethod;
  filterText?: string;
}

export type QuickVoiceIntent = { type: 'history' } | QuickVoiceSummaryIntent;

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
  cero: 0, medio: 0.5, media: 0.5, primer: 1, primero: 1, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiuno: 21, veintiun: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500,
  seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
  mil: 1_000, millon: 1_000_000, millones: 1_000_000,
};

const GENERIC_PLATFORM_WORDS = new Set(['moto', 'motos', 'rides', 'ride', 'delivery', 'eats', 'food', 'linea', 'local', 'urbano', 'urbanos']);
const EXPENSE_TERMS = /\b(?:gasto|gastos|gaste|gastado|gastada|he\s+gastado|me\s+gaste|se\s+me\s+(?:fueron|fue)|gastar|gastaron|gastamos|pague|pagar|pagaste|cobraron|eche|echar|compre|comprar|compra|costo|me\s+costo|me\s+salio|salio|meti|inverti|tanquee|repostar|repostaje|tanqueos?|gas|gasolinas?|combustibles?|naftas?|peajes?|tolls?|mantenimientos?|aceites?|repuestos?|llantas?|comidas?|almuerzos?|desayunos?|cenas?|mercados?|alimentacion|estacionamientos?|parqueaderos?|parkings?|talleres?)\b/;
const INCOME_TERMS = /\b(?:ingreso|ingresos|ingrese|ingresa|ingresaron|cobre|cobro|cobrado|recibi|recibo|recibieron|me\s+pagaron|pagaron|me\s+entro|entro|me\s+entra|entraron|me\s+cayo|gane|ganancia|ganancias|genere|produje|hice|recorri|recorrido|recorrio|maneje|conduje|recaude|facture|vend[iy]|venta|servicio|servicios|viaje|viajes|carrera|carreras|encomiendas?|envios?|entregas?|delivery)\b/;
const VOICE_MOVEMENT_ACTION_PATTERN = /\b(?:gasto|gaste|gastado|gastada|gastar|pague|pagar|cobre|cobro|cobrado|recibi|recibo|ingreso|ingrese|ingresa|ingresaron|me\s+pagaron|pagaron|me\s+entro|entro|me\s+entra|entraron|gane|genere|produje|hice|hizo|recaude|facture|vendi|compre|comprar|eche|echar|tanquee|inverti|maneje|conduje)\b/;
const AMOUNT_TAG = /\b(?:monto|montos|importe|importes|valor|valores)\b/g;
const TIP_TAG = /\b(?:propinas?|propinitas?|tips?|gratificaciones?|yapas?)\b/g;
const KM_TAG = /\b(?:km|kms|kilometro|kilometros|kilometraje|kilometrajes|distancia)\b/g;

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

function platformNameWords(name: string) {
  return [...new Set(platformNameVariants(name)
    .flatMap((variant) => normalizeWords(variant).split(' '))
    .filter((word) => word.length > 2 && !GENERIC_PLATFORM_WORDS.has(word)))];
}

function phoneticSpanishToken(value: string) {
  return value
    .replace(/h/g, '')
    .replace(/qu/g, 'k')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/ll/g, 'y')
    .replace(/y/g, 'i')
    .replace(/j/g, 'x')
    .replace(/g(?=[ei])/g, 'x')
    .replace(/rr/g, 'r')
    .replace(/(.)\1+/g, '$1');
}

function editDistance(first: string, second: string) {
  const previous = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let row = 1; row <= first.length; row += 1) {
    let diagonal = previous[0];
    previous[0] = row;
    for (let column = 1; column <= second.length; column += 1) {
      const above = previous[column];
      previous[column] = Math.min(
        previous[column] + 1,
        previous[column - 1] + 1,
        diagonal + (first[row - 1] === second[column - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[second.length];
}

interface NamedPlatformMatch extends TextSpan {
  platformId: string;
  name: string;
  score: number;
}

interface NamedPlatformCandidates {
  exactNames: NamedPlatformMatch[];
  aliases: NamedPlatformMatch[];
  contextualAliases: NamedPlatformMatch[];
  contextualBrands: NamedPlatformMatch[];
  fuzzy: NamedPlatformMatch[];
}

function findPhrases(text: string, phrase: string): TextSpan[] {
  const pattern = phrasePattern(phrase);
  if (!pattern) return [];
  const expression = new RegExp(`(^|[^a-z0-9])(${pattern})(?=$|[^a-z0-9])`, 'gi');
  return [...text.matchAll(expression)].flatMap((match) => {
    if (match.index === undefined) return [];
    const start = match.index + match[1].length;
    return [{ start, end: start + match[2].length }];
  });
}

function hasPlatformSelectionContext(text: string, span: TextSpan) {
  const before = text.slice(Math.max(0, span.start - 56), span.start);
  const after = text.slice(span.end, Math.min(text.length, span.end + 56));
  if (/(?:\b(?:en|de|del|por|para|con|desde|hasta|via|empresa|compania|plataforma|canal|modalidad|registro|registrar|registra|seleccionar|selecciona|usar|uso|trabajo|trabaje)\b)\s*$/.test(before)) return true;
  if (/\b(?:tu|mi)\s+(?:moto|motos|servicio|empresa|canal)\s*$/.test(before)) return true;
  if (/^\s*(?:empresa|compania|plataforma|canal|modalidad)\b/.test(after)) return true;
  const movementCue = /\b(?:ingreso|ingresos|servicio|servicios|viaje|viajes|carrera|carreras|hice|cobre|cobro|recibi|recibo|recaude|facture|me\s+pagaron|me\s+entro|maneje|conduje|registrar|registra)\b/.test(text);
  const startsWithEntryData = /^\s*(?:\d|monto|propina|tip|km|kilometro|distancia)\b/.test(after);
  return span.start === 0 && (movementCue || startsWithEntryData || span.end === text.trim().length);
}

function hasAdjacentPlatformName(
  spokenTokens: Array<TextSpan & { text: string }>,
  span: TextSpan,
  platform: QuickVoicePlatformChoice,
) {
  return platformNameWords(platform.name).some((nameWord) => spokenTokens.some((token) => {
    if (token.end > span.start || span.start - token.end > 24) return false;
    const normalizedName = phoneticSpanishToken(nameWord);
    const normalizedToken = phoneticSpanishToken(token.text);
    const shortestLength = Math.min(normalizedName.length, normalizedToken.length);
    if (shortestLength < 3) return false;
    const maxDistance = shortestLength <= 7 ? 1 : 2;
    return editDistance(normalizedToken, normalizedName) <= maxDistance;
  }));
}

function findNamedPlatformCandidates(text: string, platforms: QuickVoicePlatformChoice[], allowContextlessFuzzy = false): NamedPlatformCandidates {
  const exactNames = platforms.flatMap((platform) => platformNameVariants(platform.name).flatMap((name) => findPhrases(text, name)
    .map((span) => ({ ...span, platformId: platform.platformId, name: platform.name, score: normalizeWords(name).length }))));
  const aliases = platforms.flatMap((platform) => platformNameWords(platform.name).flatMap((word) => wordForms(word).flatMap((form) => findPhrases(text, form)
    .map((span) => ({ ...span, platformId: platform.platformId, name: platform.name, score: word.length })))));
  const spokenTokens = [...text.matchAll(/[a-z]+/g)].flatMap((match) => match.index === undefined
    ? []
    : [{ text: match[0], start: match.index, end: match.index + match[0].length }]);
  const fuzzy = platforms.flatMap((platform) => platformNameWords(platform.name).flatMap((nameWord) => {
    const normalizedName = phoneticSpanishToken(nameWord);
    return spokenTokens.flatMap((token) => {
      if (token.text === nameWord || Math.min(token.text.length, nameWord.length) < 3) return [];
      const normalizedToken = phoneticSpanishToken(token.text);
      const distance = editDistance(normalizedToken, normalizedName);
      const shortestLength = Math.min(normalizedToken.length, normalizedName.length);
      const maxDistance = shortestLength <= 7 ? 1 : 2;
      if (distance > maxDistance || (!allowContextlessFuzzy && !hasPlatformSelectionContext(text, token))) return [];
      return [{
        ...token,
        platformId: platform.platformId,
        name: platform.name,
        score: 100 + shortestLength * 2 + (distance === 0 ? 3 : 0) - distance,
      }];
    });
  }));
  const contextualAliases = platforms.flatMap((platform) => {
    const genericWords = [...new Set(platformNameVariants(platform.name)
      .flatMap((variant) => normalizeWords(variant).split(' '))
      .filter((word) => word.length > 2 && GENERIC_PLATFORM_WORDS.has(word)))];
    return genericWords.flatMap((word) => wordForms(word).flatMap((form) => findPhrases(text, form)
      .filter((span) => allowContextlessFuzzy || hasPlatformSelectionContext(text, span) || hasAdjacentPlatformName(spokenTokens, span, platform))
      .map((span) => ({ ...span, platformId: platform.platformId, name: platform.name, score: word.length }))));
  });
  const hasVehicleContext = (span: TextSpan) => /\b(?:tu|mi)\s+(?:moto|motos|carro|carros|auto|autos|vehiculo|vehiculos)\s*$/.test(
    text.slice(Math.max(0, span.start - 40), span.start),
  );
  const contextualBrands = platforms.flatMap((platform) => {
    const channelWords = normalizeWords(platform.name).split(' ');
    const isRideChannel = channelWords.some((word) => ['ride', 'rides', 'rider', 'riders', 'driver', 'drivers', 'moto', 'motos', 'taxi', 'taxista'].includes(word));
    if (!isRideChannel) return [];
    return [...aliases, ...fuzzy]
      .filter((match) => match.platformId === platform.platformId && hasVehicleContext(match))
      .map((match) => ({ ...match, score: match.score + 1000 }));
  });
  return { exactNames, aliases, contextualAliases, contextualBrands, fuzzy };
}

function resolveNamedPlatformMatches(matches: NamedPlatformMatch[], platforms: QuickVoicePlatformChoice[]): PlatformMatch | undefined {
  if (!matches.length) return undefined;
  const earliestStart = Math.min(...matches.map((match) => match.start));
  const earliestMatches = matches.filter((match) => match.start === earliestStart);
  const bestScore = Math.max(...earliestMatches.map((match) => match.score));
  const bestMatches = earliestMatches.filter((match) => match.score === bestScore);
  const bestIds = [...new Set(bestMatches.map((match) => match.platformId))];
  const bestMatch = [...bestMatches].sort((a, b) => b.end - a.end)[0];
  if (bestIds.length === 1) return { ...bestMatch, platformId: bestIds[0] };
  return {
    ...bestMatch,
    platformId: undefined,
    options: bestIds.flatMap((id) => {
      const platform = platforms.find((item) => item.platformId === id);
      return platform ? [{ platformId: platform.platformId, name: platform.name }] : [];
    }),
  };
}

function platformMentionRanges(text: string, platforms: QuickVoicePlatformChoice[]) {
  const candidates = findNamedPlatformCandidates(text, platforms);
  const ranges = [...candidates.exactNames, ...candidates.aliases, ...candidates.contextualAliases, ...candidates.contextualBrands, ...candidates.fuzzy];
  const unique = new Map<string, TextSpan>();
  ranges.forEach((range) => unique.set(`${range.start}:${range.end}`, { start: range.start, end: range.end }));
  return [...unique.values()];
}

function findPlatformMatch(text: string, settings: UserSettings): PlatformMatch | undefined {
  const platforms = settings.platforms.map((platform) => ({ platformId: platform.id, name: platform.name }));
  const candidates = findNamedPlatformCandidates(text, platforms);
  const matches = candidates.exactNames.length
    ? candidates.exactNames
    : candidates.contextualAliases.length
      ? candidates.contextualAliases
      : candidates.contextualBrands.length
        ? candidates.contextualBrands
        : candidates.aliases.length
          ? candidates.aliases
          : candidates.fuzzy;
  return resolveNamedPlatformMatches(matches, platforms);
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

  const candidates = findNamedPlatformCandidates(normalized, choices, true);
  const matches = candidates.exactNames.length
    ? candidates.exactNames
    : candidates.contextualAliases.length
      ? candidates.contextualAliases
      : candidates.contextualBrands.length
        ? candidates.contextualBrands
        : candidates.aliases.length
          ? candidates.aliases
          : candidates.fuzzy;
  const platformIds = [...new Set(matches.map((match) => match.platformId))];
  if (platformIds.length !== 1) return undefined;
  const bestMatch = matches.filter((match) => match.platformId === platformIds[0])
    .sort((a, b) => b.score - a.score || a.start - b.start || (b.end - b.start) - (a.end - a.start))[0];
  return {
    platformId: bestMatch.platformId,
    start: bestMatch.start,
    end: bestMatch.end,
    remainingText: `${normalized.slice(0, bestMatch.start)} ${normalized.slice(bestMatch.end)}`.trim(),
  };
}

export function areQuickVoicePlatformVariants(choices: QuickVoicePlatformChoice[]) {
  if (choices.length < 2) return false;
  const names = choices.map((choice) => normalizeWords(choice.name).split(' ').filter(Boolean));
  const shortestName = Math.min(...names.map((name) => name.length));
  let sharedPrefixLength = 0;
  while (sharedPrefixLength < shortestName - 1
    && names.every((name) => name[sharedPrefixLength] === names[0][sharedPrefixLength])) {
    sharedPrefixLength += 1;
  }
  const base = names[0].slice(0, sharedPrefixLength);
  if (!base.some((word) => word.length > 2 && !['del', 'de', 'la', 'las', 'el', 'los', 'the'].includes(word))) return false;
  const variants = names.map((name) => name.slice(sharedPrefixLength).join(' '));
  return variants.every(Boolean) && new Set(variants).size === variants.length;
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
  let lastScale = 0;
  for (const word of words) {
    if (word === 'y') continue;
    const value = NUMBER_WORDS[word];
    if (value === undefined) return null;
    if (value === 1_000 || value === 1_000_000) {
      total += (group || 1) * value;
      group = 0;
      lastScale = value;
    } else if (value === 0.5 && total > 0 && group === 0 && lastScale > 0) {
      group += lastScale * value;
      lastScale = 0;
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

function readOperand(tokens: Token[], index: number, country: UserSettings['country'] = 'CO'): NumberPart & { nextIndex: number } | null {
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

  const localLucaValue = country === 'PE' ? 1 : 1_000;
  const amountMultipliers: Record<string, number> = {
    mil: 1_000,
    miles: 1_000,
    k: 1_000,
    luca: localLucaValue,
    lucas: localLucaValue,
    palo: 1_000_000,
    palos: 1_000_000,
    palito: 1_000_000,
    palitos: 1_000_000,
    barra: 1_000_000,
    barras: 1_000_000,
    millon: 1_000_000,
    millones: 1_000_000,
  };
  while (amountMultipliers[tokens[part.nextIndex]?.text]) {
    const multiplierToken = tokens[part.nextIndex];
    part = {
      ...part,
      value: part.value * amountMultipliers[multiplierToken.text],
      end: multiplierToken.end,
      nextIndex: part.nextIndex + 1,
    };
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

function readNumberCandidate(tokens: Token[], index: number, text: string, country: UserSettings['country'] = 'CO'): NumberCandidate | null {
  const first = readOperand(tokens, index, country);
  if (!first) return null;
  const operands: NumberPart[] = [{ value: first.value, start: first.start, end: first.end }];
  const operators: ArithmeticOperator[] = [];
  let cursor = first.nextIndex;
  while (cursor < tokens.length) {
    const operator = readOperator(tokens, cursor);
    if (!operator) break;
    const next = readOperand(tokens, operator.nextIndex, country);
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

function collectNumberCandidates(text: string, excluded: TextSpan[] = [], country: UserSettings['country'] = 'CO') {
  const tokens = tokenize(text);
  const overlapsExcluded = (span: TextSpan) => excluded.some((range) => rangesOverlap(span, range));
  const candidates: NumberCandidate[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    if (overlapsExcluded(tokens[index])) continue;
    const candidate = readNumberCandidate(tokens, index, text, country);
    if (!candidate || candidate.start < 0 || candidate.end > text.length) continue;
    if (overlapsExcluded(candidate)) continue;
    candidates.push(candidate);
  }
  return candidates.filter((candidate, index) => !candidates.some((other, otherIndex) => otherIndex < index
    && other.start <= candidate.start
    && other.end >= candidate.end
    && (other.start < candidate.start || other.end > candidate.end)));

}

function findTaggedNumber(candidates: NumberCandidate[], text: string, tag: RegExp, excludedParts: NumberPart[] = []) {
  const atoms = new Map<string, NumberPart>();
  candidates.forEach((candidate) => candidate.operands.forEach((part) => atoms.set(`${part.start}:${part.end}`, part)));
  const atomList = [...atoms.values()].filter((part) => !excludedParts.some((excluded) => excluded.start === part.start && excluded.end === part.end));
  const tags = [...text.matchAll(new RegExp(tag.source, tag.flags.replace('g', '') + 'g'))];
  let best: { part: NumberPart; distance: number } | undefined;
  tags.forEach((match) => {
    if (match.index === undefined) return;
    const tagStart = match.index;
    const tagEnd = tagStart + match[0].length;
    atomList.forEach((part) => {
      const beforeTag = part.end <= tagStart;
      const distance = beforeTag
        ? tagStart - part.end
        : part.start >= tagEnd
          ? part.start - tagEnd
          : 0;
      if (distance > 24) return;
      const bridge = beforeTag ? text.slice(part.end, tagStart) : text.slice(tagEnd, part.start);
      const crossesAnotherField = /\b(?:y|o|mas|menos|monto|montos|importe|valor|propina|tip|km|kms|kilometro|kilometros|distancia)\b/.test(bridge);
      const isNaturalConnector = /^\s*(?:(?:de|del|por|para|a|en)\s*)?$/.test(bridge);
      const adjustedDistance = distance + (crossesAnotherField ? 24 : 0) - (isNaturalConnector ? 1 : 0);
      if (!best || adjustedDistance < best.distance || (adjustedDistance === best.distance && beforeTag && part.start < best.part.start)) {
        best = { part, distance: adjustedDistance };
      }
    });
  });
  return best?.part;
}

function rangesOverlap(first: TextSpan, second: TextSpan) {
  return first.start < second.end && first.end > second.start;
}

function findPaymentMethod(text: string, settings: UserSettings, platformSpan?: TextSpan, excludedSpans: TextSpan[] = []) {
  const aliases: Partial<Record<PaymentMethod, string[]>> = {
    cash: ['efectivo', 'cash', 'en efectivo', 'al contado'],
    transfer: ['transferencia', 'transfer', 'transferencia bancaria', 'por transferencia'],
    mobile_payment: ['pago movil', 'pagomovil', 'movil'],
    zelle: ['zelle'],
    binance: ['binance'],
    zinli: ['zinli'],
    nequi: ['nequi'],
    daviplata: ['daviplata'],
    transfiya_breb: ['transfiya', 'bre b', 'breb'],
    yape: ['yape'],
    plin: ['plin'],
    card_pos: ['tarjeta', 'tarjeta de credito', 'tarjeta de debito', 'credito', 'debito', 'pos'],
    digital: ['digital'],
    delivery: ['encomienda'],
  };
  const matches = paymentOptions(settings.country).flatMap((method) => {
    const methodAliases = [...new Set([method.label, method.id.replace(/_/g, ' '), ...(aliases[method.id] || [])])];
    return methodAliases.flatMap((alias) => {
      const span = findPhrase(text, alias);
      if (!span || (platformSpan && rangesOverlap(span, platformSpan)) || excludedSpans.some((excluded) => rangesOverlap(span, excluded))) return [];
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

interface VoiceNoteInstruction {
  clear: boolean;
  explicit: boolean;
  commandContext?: boolean;
  clearRange?: TextSpan;
  body?: TextSpan;
}

const NOTE_NOUN_PATTERN = '(?:notas?|comentarios?|observaciones?|detalles?|descripci(?:on|ones)|anotaciones?|mensajes?)';
const NOTE_DETERMINER_PATTERN = String.raw`(?:(?:ningun[oa]?|un(?:o|a)?|la|el|las|los|tod[oa]s?|mi|tu|su|algun[oa]s?)\s+)*`;
const NOTE_OBJECT_PATTERN = String.raw`(?:ni\s+)?${NOTE_DETERMINER_PATTERN}(?:sol[oa]s?\s+)?${NOTE_NOUN_PATTERN}(?:\s+(?:alguna|ninguna|completa|completo|entera|entero|por\s+completo))?`;
const NOTE_WRITE_VERB_PATTERN = String.raw`(?:dej\w*|pon\w*|coloc\w*|agreg\w*|anot\w*|registr\w*|escrib\w*|inclu\w*|anad\w*|apunt\w*|asent\w*|tom\w*)`;
const NOTE_CLEAR_VERB_PATTERN = String.raw`(?:borr\w*|elimin\w*|quit\w*|limpi\w*|vaci\w*|remov\w*|suprim\w*|descart\w*|retir\w*|sac\w*)`;
const NOTE_ANYTHING_PATTERN = String.raw`(?:nada(?:\s+(?:de\s+)?(?:la\s+)?${NOTE_NOUN_PATTERN})?|ningun[oa]?\s+(?:tipo\s+de\s+)?${NOTE_NOUN_PATTERN})`;
const NOTE_NAMED_DISCARD_PATTERN = String.raw`(?:nada\s+(?:de\s+)?(?:la\s+)?${NOTE_NOUN_PATTERN}|ningun[oa]?\s+(?:tipo\s+de\s+)?${NOTE_NOUN_PATTERN})`;
const NOTE_TARGET_PATTERN = String.raw`(?:${NOTE_OBJECT_PATTERN}|(?:el\s+)?(?:contenido|texto|mensaje|informacion)(?:\s+(?:completo|completa|entero|entera|por\s+completo))?|(?:el\s+)?(?:contenido|texto|mensaje|informacion)\s+(?:de|en)\s+(?:la\s+)?${NOTE_OBJECT_PATTERN}|lo\s+que\s+(?:(?:se\s+)?(?:escribi|escribio|anote|anoto|registre|registro|deje|dejo)|(?:esta\s+)?(?:escrito|anotado|registrado|dejado))\s+(?:en\s+(?:la\s+)?)?${NOTE_OBJECT_PATTERN}|lo\s+que\s+(?:hay|dice|diga|se\s+lee)\s+(?:en\s+(?:la\s+)?)?${NOTE_OBJECT_PATTERN})`;
const CLEAR_NOTE_PATTERNS = [
  new RegExp(String.raw`\b(?:sin\s+(?:(?:(?:${NOTE_WRITE_VERB_PATTERN})\s+)?(?:${NOTE_TARGET_PATTERN}|${NOTE_NAMED_DISCARD_PATTERN})|(?:${NOTE_WRITE_VERB_PATTERN})\s+nada))\b`),
  new RegExp(String.raw`\b${NOTE_NAMED_DISCARD_PATTERN}\b`),
  new RegExp(String.raw`\bno\s+(?:(?:(?:quiero|deseo|necesito|prefiero|debo|puedo)\s+(?:que\s+)?(?:me\s+)?)|(?:que\s+)?(?:me|te|le|les|nos)\s+)?${NOTE_WRITE_VERB_PATTERN}\s+(?:${NOTE_TARGET_PATTERN}|${NOTE_ANYTHING_PATTERN})\b`),
  new RegExp(String.raw`\bno\s+(?:quiero|deseo|necesito|prefiero|debo)\s+(?:${NOTE_TARGET_PATTERN}|${NOTE_NAMED_DISCARD_PATTERN})\b`),
  new RegExp(String.raw`\bno\s+(?:hay|queda|existe|tengo|tiene)\s+${NOTE_TARGET_PATTERN}\b`),
  new RegExp(String.raw`\b${NOTE_CLEAR_VERB_PATTERN}\s+(?:(?:por\s+favor|porfa|por\s+completo|me|lo|la|los|las|todo|toda|todos|todas|completamente)\s+)*(?:${NOTE_TARGET_PATTERN})\b`),
  new RegExp(String.raw`\b${NOTE_TARGET_PATTERN}\s+(?:borrala|borrarlo|eliminala|eliminarlo|quitamela|quitamelo|limpiala|limpiarlo|vaciala|vaciarlos)\b`),
];
const VOICE_FIELD_CORRECTION_PATTERN = /\b(?:corr(?:eg|ig|ij)\w*|correcci\w*|ajust\w*|actualiz\w*|actualic\w*|modific\w*|modifiq\w*|edit\w*|cambi\w*|rectific\w*|rectifiq\w*|revis\w*|arregl\w*|enmend\w*|enmiend\w*|reemplaz\w*|reemplac\w*|sustituy\w*)\b/;
const VOICE_CORRECTION_CONTEXT_PATTERN = /\b(?:corr(?:eg|ig|ij)\w*|correcci\w*|ajust\w*|actualiz\w*|actualic\w*|modific\w*|modifiq\w*|edit\w*|cambi\w*|rectific\w*|rectifiq\w*|revis\w*|arregl\w*|enmend\w*|enmiend\w*|reemplaz\w*|reemplac\w*|sustituy\w*|registr\w*|anot\w*|agreg\w*|apunt\w*|pon\w*|coloc\w*|escrib\w*|guard\w*)\b/;
const NOTE_CONTENT_ACTION_PATTERN = String.raw`(?:dig\w*|dij\w*|decir|inclu\w*|escrib\w*|agreg\w*|anad\w*|anot\w*|pon\w*|dej\w*|mencion\w*|indic\w*|qued\w*|se\w*)`;
const VOICE_CLEAR_NOTE_FOLLOWING_COMMAND_PATTERN = new RegExp(String.raw`^(?:${VOICE_FIELD_CORRECTION_PATTERN.source}|${VOICE_CORRECTION_CONTEXT_PATTERN.source}|${VOICE_MOVEMENT_ACTION_PATTERN.source}|${AMOUNT_TAG.source}|${TIP_TAG.source}|${KM_TAG.source}|\b(?:pago|pagos|forma|formas|metodo|metodos|medio|medios|empresa|compania|plataforma|canal|modalidad|selecciona|seleccionar|elige|usa|usar)\b)`);
const NOTE_CORRECTION_INTRO_PATTERN = String.raw`(?:(?:para\s+(?:que\s+)?)?${NOTE_CONTENT_ACTION_PATTERN}(?:\s+que)?|que\s+${NOTE_CONTENT_ACTION_PATTERN}(?:\s+que)?|con\s+(?:(?:el|la|lo|los|las|un|una|unos|unas)\s+)?(?:texto|frase|palabras?|mensaje|contenido|siguiente)|lo\s+siguiente|(?:a|como|para|con|que\s+diga|que\s+dice|que\s+quede|es|de|diciendo))`;

function extendVoiceNoteClearRange(text: string, range: TextSpan): TextSpan {
  const suffix = text.slice(range.end);
  const continuation = /^\s*que\s+(?:dig\w*|dij\w*|decir|conteng\w*|inclu\w*|mencion\w*|teng\w*|qued\w*|se\w*)\b/.exec(suffix);
  if (!continuation) return range;

  const contentStart = range.end + continuation[0].length;
  const remaining = text.slice(contentStart);
  for (const boundary of remaining.matchAll(/[,;]|\b(?:y|pero|ademas|tambien)\b/g)) {
    if (boundary.index === undefined) continue;
    const afterBoundary = remaining.slice(boundary.index + boundary[0].length).trimStart();
    if (VOICE_CLEAR_NOTE_FOLLOWING_COMMAND_PATTERN.test(afterBoundary)) {
      return { start: range.start, end: contentStart + boundary.index };
    }
  }
  return { start: range.start, end: text.length };
}

function removeVoiceActionVerbs(text: string) {
  return text.replace(/\b(?:corr(?:eg|ig|ij)\w*|correcci\w*|ajust\w*|actualiz\w*|actualic\w*|modific\w*|modifiq\w*|edit\w*|cambi\w*|rectific\w*|rectifiq\w*|revis\w*|arregl\w*|enmend\w*|enmiend\w*|reemplaz\w*|reemplac\w*|sustituy\w*|realic(?:e|es|en|emos|iendo)|realiz(?:a|as|an|amos|ar|are|aria|aron|ado|ada|ando|o)|efectu(?:e|es|en|emos|amos|ar|aron|ado|ada|ando|o)|ejecut(?:e|es|en|emos|ar|aron|ado|ada|ando|o)|haga|hagan|hacer|hice|hizo|registra\w*|anota\w*|agrega\w*|anad\w*|apunta\w*|selecciona\w*|elige|elijo|usa\w*|guarda\w*|pon\w*|coloc\w*|escrib\w*|borr\w*|elimin\w*|limpi\w*|quit\w*)\b/g, ' ');
}

function trimVoiceCommandConnectors(text: string) {
  return text
    .trim()
    .replace(/^(?:(?:a|al|y|de|del|para|con|por|que|es|la|el|las|los|un|una|ahora|entonces|favor)(?:\s+|$))+/g, '')
    .replace(/(?:\s+(?:a|al|y|de|del|para|con|por|que|es|la|el|las|los|un|una|ahora|entonces|favor))+$/g, '')
    .trim();
}

function findVoiceNoteInstruction(text: string): VoiceNoteInstruction {
  const matchedClearRange = CLEAR_NOTE_PATTERNS.flatMap((pattern) => {
    const match = pattern.exec(text);
    return match && match.index !== undefined ? [{ start: match.index, end: match.index + match[0].length }] : [];
  }).sort((first, second) => first.start - second.start || second.end - first.end)[0];
  const clearRange = matchedClearRange ? extendVoiceNoteClearRange(text, matchedClearRange) : undefined;
  if (clearRange) return { clear: true, explicit: true, clearRange };
  const marker = /\b(?:nota|comentario|observacion|detalle|descripcion|anotacion)\b/.exec(text);
  if (!marker || marker.index === undefined) return { clear: false, explicit: false };
  const markerEnd = marker.index + marker[0].length;
  const commandContext = VOICE_CORRECTION_CONTEXT_PATTERN.test(text.slice(0, marker.index));
  const optionalIntro = (commandContext
    ? new RegExp(String.raw`^\s*(?:[:,;-]\s*)?(?:${NOTE_CORRECTION_INTRO_PATTERN}\b\s*)?`)
    : /^\s*(?:[:,;-]\s*)?(?:(?:es|de|que\s+diga|que\s+dice|diciendo)\b\s*)?/).exec(text.slice(markerEnd));
  const start = markerEnd + (optionalIntro?.[0].length || 0);
  const fieldPattern = /\b(?:monto|montos|importe|importes|valor|valores|cantidad|cantidades|propina|propinas|propinita|propinitas|tip|tips|gratificacion|gratificaciones|yapa|yapas|km|kms|kilometro|kilometros|kilometraje|kilometrajes|distancia|descripcion|comentario|observacion)\b/g;
  const tokens = tokenize(text);
  const numericParts = tokens.flatMap((_, index) => {
    const part = readOperand(tokens, index);
    return part ? [{ start: part.start, end: part.end }] : [];
  });
  const fieldBoundaries = [...text.matchAll(fieldPattern)].flatMap((match) => {
    if (match.index === undefined || match.index < start) return [];
    const tagStart = match.index;
    const tagEnd = tagStart + match[0].length;
    const boundaries: Array<{ position: number; distance: number }> = [];
    numericParts.forEach((part) => {
      if (part.start >= tagEnd && part.start - tagEnd <= 24) {
        const bridge = text.slice(tagEnd, part.start);
        if (/^[\s,:;-]*(?:(?:de|del|por|para|es|son|a)\s+)?$/.test(bridge)) {
          boundaries.push({ position: tagStart, distance: part.start - tagEnd });
        }
      } else if (part.end <= tagStart && tagStart - part.end <= 24) {
        const bridge = text.slice(part.end, tagStart);
        if (/^[\s,;:-]*(?:de|del|por|para|a)\s*$/.test(bridge)) {
          boundaries.push({ position: part.start, distance: tagStart - part.end });
        }
      }
    });
    const closest = boundaries.sort((first, second) => first.distance - second.distance)[0];
    return closest ? [closest.position] : [];
  });
  const end = fieldBoundaries.length ? Math.min(...fieldBoundaries) : text.length;
  const bodyText = text.slice(start, end);
  const bodyCommandContext = VOICE_CORRECTION_CONTEXT_PATTERN.test(bodyText)
    || /\b(?:realic\w*|realiz\w*|efectu\w*|ejecut\w*|haga|hagan|hacer|hice|hizo)\b/.test(bodyText);
  return { clear: false, explicit: true, commandContext: commandContext || bodyCommandContext, body: { start, end } };
}

function withLeadingConnector(text: string, span: TextSpan): TextSpan {
  const prefixStart = Math.max(0, span.start - 24);
  const prefix = text.slice(prefixStart, span.start);
  const context = /(?:\b(?:en|de|del|por|para|con)\s+)?\b(?:tu|mi)\s+(?:moto|motos|delivery|reparto|servicio|empresa|canal)\s+$/.exec(prefix);
  if (context) return { start: prefixStart + context.index, end: span.end };
  const connector = /\b(?:en|de|del|por|para|con|a|al)\s+$/.exec(prefix);
  return connector ? { start: prefixStart + connector.index, end: span.end } : span;
}

function localNoteRanges(text: string, body: TextSpan, spans: TextSpan[]) {
  return spans.flatMap((span) => {
    const expanded = withLeadingConnector(text, span);
    const start = Math.max(body.start, expanded.start);
    const end = Math.min(body.end, expanded.end);
    return end > start ? [{ start: start - body.start, end: end - body.start }] : [];
  });
}

function buildNote(
  text: string,
  candidates: NumberCandidate[],
  noteInstruction: VoiceNoteInstruction,
  platformSpans: TextSpan[],
  paymentSpan?: TextSpan,
) {
  if (noteInstruction.clear) return undefined;

  const numberRanges = new Map<string, TextSpan>();
  candidates.forEach((candidate) => {
    candidate.operands.forEach((part) => numberRanges.set(`${part.start}:${part.end}`, part));
    if (candidate.operators.length) numberRanges.set(`${candidate.start}:${candidate.end}`, candidate);
  });
  const removalRanges = [
    ...numberRanges.values(),
    ...platformSpans.map((span) => withLeadingConnector(text, span)),
    ...(paymentSpan ? [withLeadingConnector(text, paymentSpan)] : []),
  ];

  if (noteInstruction.body) {
    const body = noteInstruction.body;
    const noteBody = removeRanges(text.slice(body.start, body.end), localNoteRanges(text, body, [...platformSpans, ...(paymentSpan ? [paymentSpan] : [])]));
    const actionCleaned = removeVoiceActionVerbs(noteBody);
    let note = actionCleaned
      .replace(/\b(?:por\s+favor|porfa|oye|mira|bueno|entonces|ahora|registra(?:r|do|da)?|registre|anota(?:r)?|agrega(?:r)?|apunta(?:r)?|selecciona(?:r)?|elige|elijo|usa(?:r)?|cambia(?:r)?|guarda(?:r)?|hice|hizo|hicieron|ingrese|ingresa|ingresaron|gaste|gastado|gastada|gastar|gastaron|gastamos|pague|pagar|pagaste|pagaron|cobre|cobro|cobrado|recibi|recibo|recibieron|recaude|facture|monto|montos|cantidad|cantidades|importe|importes|valor|valores|categoria|categorias|tipo|tipos|movimiento|movimientos|campo|campos|forma|formas|metodo|metodos|medio|medios|plataforma|plataformas|empresa|empresas|compania|companias|canal|canales|modalidad|modalidades|propina|propinas|tip|tips|kilometro|kilometros|km|kms|descripcion|descripciones|nota|notas|observacion|observaciones|comentario|comentarios|detalle|detalles)\b/g, ' ')
      .replace(/[^a-z0-9\s'-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (actionCleaned !== noteBody || noteInstruction.commandContext) note = trimVoiceCommandConnectors(note);
    return note || undefined;
  }

  const sourceNote = removeRanges(text, removalRanges);
  const actionCleaned = removeVoiceActionVerbs(sourceNote);
  let note = actionCleaned
    .replace(/\b(?:por favor|porfa|oye|mira|bueno|entonces|ahora|registra|registrar|registre|anota|anotar|agrega|agregar|apunta|apuntar|empresa|empresas|compania|companias|plataforma|plataformas|canal|canales|modalidad|modalidades|categoria|categorias|tipo|tipos|movimiento|movimientos|campo|campos|forma|formas|metodo|metodos|medio|medios|selecciona|seleccionar|elige|elijo|usa|usar|quiero|cambia|cambiar|cambio|guarda|guardar|guarde|monto|montos|importe|importes|valor|valores|cantidad|cantidades|descripcion|descripciones|nota|notas|comentario|comentarios|observacion|observaciones|detalle|detalles|ingreso|ingresos|ingrese|ingresa|gasto|gastos|gaste|gastado|gastada|gastar|gastaron|gastamos|me\s+gaste|se\s+me\s+(?:fueron|fue)|pague|pagar|pagaste|pagaron|pagan|pago|cobraron|eche|echar|cobre|cobro|cobrado|recibi|recibo|recibieron|gane|ganancia|ganancias|genere|produje|hice|hizo|hicieron|recaude|facture|vendi|venta|me\s+pagaron|pagaron|me\s+entro|entro|me\s+entra|entraron|me\s+cayo|costo|compre|comprar|compra|servicio|servicios|en|de|del|la|el|los|las|un|una|unos|unas|al|para|con|mas|menos|por|entre|dividido|multiplicado|veces|efectivo|transferencia|transfer|cash|movil|encomiendas?|envios?|delivery|propinas?|propinitas?|tips?|gratificaciones?|yapas?|km|kms|kilometro|kilometros|kilometrajes?|calcula|calcular|pesos?|bolivares?|soles?|dolares?|usd|cop|pen|ves|bs|lucas?|palos?|palitos?|barras?|zelle|binance|zinli|nequi|daviplata|transfiya|breb|yape|plin|tarjeta|pos|viaje|viajes|carrera|carreras|entrega|entregas|recorri|recorrer|recorrido|recorrio|maneje|manejar|conduje|conducir)\b/g, ' ')
    .replace(/\b(?:gasolinas?|combustibles?|gas|naftas?|tanqueos?|tanquee|repostajes?|peajes?|tolls?|estacionamientos?|parqueaderos?|parkings?|comidas?|almuerzos?|desayunos?|cenas?|mercados?|alimentacion|mantenimientos?|aceites?|repuestos?|llantas?|talleres?|otro)\b/g, ' ')
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:y\s*)+|(?:\s*y)+$/g, '')
    .trim();
  if (actionCleaned !== sourceNote) note = trimVoiceCommandConnectors(note);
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

  const platformDefinitions = settings.platforms.map((platform) => ({ platformId: platform.id, name: platform.name }));
  const noteInstruction = findVoiceNoteInstruction(normalized);
  const clearRemainder = noteInstruction.clearRange ? removeRanges(normalized, [noteInstruction.clearRange]) : '';
  const clearRemainderPlatformSpans = platformMentionRanges(clearRemainder, platformDefinitions);
  const clearRemainderHasTaggedField = [AMOUNT_TAG, TIP_TAG, KM_TAG].some((tag) => new RegExp(tag.source, 'i').test(clearRemainder));
  const clearRemainderHasCommand = VOICE_FIELD_CORRECTION_PATTERN.test(clearRemainder)
    || VOICE_CORRECTION_CONTEXT_PATTERN.test(clearRemainder)
    || VOICE_MOVEMENT_ACTION_PATTERN.test(clearRemainder)
    || /\b(?:selecciona|seleccionar|elige|usa|usar)\b/.test(clearRemainder);
  const clearRemainderHasPaymentInstruction = /\b(?:pago|pagos|forma|formas|metodo|metodos|medio|medios)\b/.test(clearRemainder)
    && Boolean(findPaymentMethod(clearRemainder, settings, undefined, clearRemainderPlatformSpans));
  const clearRemainderHasNumber = noteInstruction.clear
    && collectNumberCandidates(clearRemainder, clearRemainderPlatformSpans, settings.country).length > 0;
  const hasClearCompanionData = clearRemainderHasCommand
    || clearRemainderHasTaggedField
    || clearRemainderHasPaymentInstruction
    || clearRemainderHasNumber;
  const noteClearOnly = noteInstruction.clear && !hasClearCompanionData;
  const possiblePlatformMatch = noteClearOnly ? undefined : findPlatformMatch(normalized, settings);
  const platformMatch = possiblePlatformMatch && !(noteInstruction.clearRange && rangesOverlap(possiblePlatformMatch, noteInstruction.clearRange))
    ? possiblePlatformMatch
    : undefined;
  const platformSpans = platformMentionRanges(normalized, platformDefinitions);
  if (platformMatch && !platformSpans.some((span) => span.start === platformMatch.start && span.end === platformMatch.end)) {
    platformSpans.push({ start: platformMatch.start, end: platformMatch.end });
  }
  const numberExclusions = [
    ...platformSpans,
    ...(platformMatch ? [platformMatch] : []),
    ...(noteInstruction.body ? [noteInstruction.body] : []),
    ...(noteInstruction.clearRange ? [noteInstruction.clearRange] : []),
  ];
  const numberCandidates = collectNumberCandidates(normalized, numberExclusions, settings.country);
  const allParts = numberCandidates.flatMap((candidate) => candidate.operands);
  const uniqueAtoms = new Map<string, NumberPart>();
  allParts.forEach((part) => uniqueAtoms.set(`${part.start}:${part.end}`, part));
  const atoms = [...uniqueAtoms.values()];
  const tipPart = findTaggedNumber(numberCandidates, normalized, TIP_TAG);
  const kmPart = findTaggedNumber(numberCandidates, normalized, KM_TAG, tipPart ? [tipPart] : []);
  const amountPart = findTaggedNumber(numberCandidates, normalized, AMOUNT_TAG, [tipPart, kmPart].filter((part): part is NumberPart => Boolean(part)));
  const isTip = (part: NumberPart) => Boolean(tipPart && part.start === tipPart.start && part.end === tipPart.end);
  const isKm = (part: NumberPart) => Boolean(kmPart && part.start === kmPart.start && part.end === kmPart.end);

  let amount: number | undefined;
  let calculation: string | undefined;
  const expressions = numberCandidates.filter((candidate) => candidate.operators.length > 0).sort((a, b) => a.start - b.start);
  const amountPartInExpression = amountPart && expressions.some((expression) => expression.operands.some((part) => part.start === amountPart.start && part.end === amountPart.end));
  if (amountPart && !amountPartInExpression && !isTip(amountPart) && !isKm(amountPart) && amountPart.value > 0 && amountPart.value <= MAX_AMOUNT) {
    amount = amountPart.value;
  }
  for (const expression of expressions) {
    if (amount !== undefined) break;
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

  if (amount === undefined && amountPart && !isTip(amountPart) && !isKm(amountPart)
    && amountPart.value > 0 && amountPart.value <= MAX_AMOUNT) {
    amount = amountPart.value;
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
  const paymentMatch = noteClearOnly
    ? undefined
    : findPaymentMethod(normalized, settings, platformMatch, noteInstruction.clearRange ? [noteInstruction.clearRange] : []);
  const movementIntentText = removeRanges(normalized, [
    ...(platformMatch ? [platformMatch] : []),
    ...(paymentMatch ? [paymentMatch] : []),
    ...(noteInstruction.clearRange ? [noteInstruction.clearRange] : []),
  ]);
  const hasIndependentEntryData = amount !== undefined || Boolean(platformMatch) || tip !== undefined || km !== undefined || Boolean(paymentMatch);
  const hasIndependentIntent = !noteInstruction.clear || hasIndependentEntryData || hasClearCompanionData;
  const isExpense = hasIndependentIntent && EXPENSE_TERMS.test(movementIntentText);
  const isIncome = hasIndependentIntent && !isExpense && (INCOME_TERMS.test(movementIntentText) || Boolean(tipPart));
  const type: MovementType = isExpense ? 'expense' : isIncome ? 'income' : fallbackType;
  const encomienda = hasIndependentIntent && type === 'income' && /\b(?:encomienda|envio|entrega|mensajeria|paquete|delivery)\b/.test(movementIntentText);
  let category: string | undefined;
  if (hasIndependentIntent && type === 'expense') {
    if (/\b(?:gasolinas?|combustibles?|gas|naftas?|tanqueos?|tanquee|repostajes?)\b/.test(movementIntentText)) category = 'Combustible';
    else if (/\b(?:peajes?|tolls?|estacionamientos?|parqueaderos?|parkings?)\b/.test(movementIntentText)) category = 'Peaje';
    else if (/\b(?:comidas?|almuerzos?|desayunos?|cenas?|mercados?|alimentacion)\b/.test(movementIntentText)) category = 'Alimentación';
    else if (/\b(?:mantenimientos?|aceites?|repuestos?|llantas?|talleres?)\b/.test(movementIntentText)) category = 'Mantenimiento';
    else if (isExpense || (!noteInstruction.clear && !noteInstruction.explicit && !VOICE_CORRECTION_CONTEXT_PATTERN.test(normalized))) category = 'Otro';
  }

  const note = buildNote(normalized, numberCandidates, noteInstruction, platformSpans, paymentMatch);
  const clearNote = noteInstruction.clear || (noteInstruction.explicit && !note && !noteInstruction.commandContext);
  if (amount === undefined && !platformMatch && !category && !tip && !km && !encomienda && !paymentMatch && !note && !clearNote) return null;

  return {
    amount,
    type,
    platformId: platformMatch?.platformId,
    platformChoices: platformMatch?.options,
    category,
    note,
    clearNote: clearNote || undefined,
    tip,
    km,
    encomienda,
    paymentMethod: paymentMatch?.id,
    calculation,
  };
}

export interface QuickVoiceTranscriptCandidate {
  transcript: string;
  confidence?: number;
  isFinal?: boolean;
}

export function chooseQuickVoiceTranscript(
  candidates: QuickVoiceTranscriptCandidate[],
  settings: UserSettings,
  fallbackPlatformId: string,
  fallbackType: MovementType = 'income',
) {
  let selected = '';
  let selectedScore = Number.NEGATIVE_INFINITY;
  candidates.forEach((candidate) => {
    const transcript = candidate.transcript.trim();
    if (!transcript) return;
    const parsed = parseQuickVoiceEntry(transcript, settings, fallbackPlatformId, fallbackType);
    const recognizedFields = parsed
      ? [
        parsed.amount !== undefined ? 4 : 0,
        parsed.platformId ? 4 : 0,
        parsed.platformChoices?.length ? 3 : 0,
        parsed.clearNote ? 4 : 0,
        parsed.category ? 2 : 0,
        parsed.tip !== undefined ? 2 : 0,
        parsed.km !== undefined ? 2 : 0,
        parsed.paymentMethod ? 2 : 0,
        parsed.encomienda ? 1 : 0,
        parsed.note ? 1 : 0,
      ].reduce((score, fieldScore) => score + fieldScore, 0)
      : -4;
    const confidence = Number.isFinite(candidate.confidence)
      ? Math.max(0, Math.min(1, candidate.confidence || 0)) * 0.2
      : 0;
    const finality = candidate.isFinal ? 0.15 : 0;
    const score = recognizedFields + confidence + finality;
    if (score > selectedScore) {
      selected = transcript;
      selectedScore = score;
    }
  });
  return selected;
}

const VOICE_MONTHS = new Map<string, number>([
  ['enero', 0], ['ene', 0], ['febrero', 1], ['feb', 1],
  ['marzo', 2], ['mar', 2], ['abril', 3], ['abr', 3],
  ['mayo', 4], ['junio', 5], ['jun', 5], ['julio', 6], ['jul', 6],
  ['agosto', 7], ['ago', 7], ['septiembre', 8], ['setiembre', 8], ['sept', 8], ['sep', 8], ['set', 8],
  ['octubre', 9], ['oct', 9], ['noviembre', 10], ['nov', 10], ['diciembre', 11], ['dic', 11],
]);
const VOICE_MONTH_LABELS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const VOICE_WEEKDAYS = new Map<string, number>([
  ['domingo', 0], ['dom', 0], ['lunes', 1], ['lun', 1], ['martes', 2], ['mar', 2],
  ['miercoles', 3], ['mier', 3], ['mie', 3], ['jueves', 4], ['jue', 4],
  ['viernes', 5], ['vie', 5], ['sabado', 6], ['sab', 6],
]);
const VOICE_QUERY_STOP_WORDS = new Set(`
  a al algo algun alguna algunos algunas ano anio anos anterior anteriores anteayer antier aqui ayer
  cada como con cuanto cuanta cuantos cuantas de del desde dia dias dime dame decir el ella ellas ellos en
  entre era es esta este estas estos fue hice hacer hacia hasta hoy la las le les lo los me mi mis mucho
  mucha muchos muchas mas menos mes meses mismo misma muy nada ni no nos nuestro nuestra nuestros nuestras
  numero o por para que quien quiero quieres quisiera queremos quisiera resumen resumeme resume sacame
  semana semanas sobre son sonre sumame tanto tanta tantos tantas tiene tuvieron ver veras via vos y
  manana anoche madrugada tarde noche mediodia pasadas pasado proximas proximo siguiente siguientes
  ultimo ultima ultimos ultimas actual actuales durante mientras al dia del dia semana pasada del mes
  ingreso ingresos ingrese ingresaron gana gane ganado ganancia ganancias ganaste ganaron genero genere
  produje producir produccion cobre cobro cobrado recibi recibo recibido hice hizo hiciste hicieron
  gasto gastos gaste gastado gastada pagar pague pagaste pago pagaron costo costo me salio salio
  servicio servicios viaje viajes carrera carreras encomienda envio entrega entregas movimiento movimientos
  registro registros total totales monto montos dinero plata efectivo cash transferencia transferencias
  calculo neto neta libre real resumen movimientos cuantos cuantos
  pago movil pagos zelle binance zinli nequi daviplata transfiya breb yape plin tarjeta pos
  pesos peso bolivar bolivares soles sol dolar dolares usd cop pen ves bs luca lucas palo palos palito palitos barra barras
  mil miles millon millones km kms kilometro kilometros kilometros recorridos recorrido
  empresa plataforma canal moto motos para el la los las mi de por en
`.split(/\s+/).filter(Boolean));

function voiceDayStart(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function voiceDayLabel(date: Date) {
  const key = localDateKey(date);
  const [year, month, day] = key.split('-').map(Number);
  const dateAtNoon = new Date(year, month - 1, day, 12);
  return `el ${new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(dateAtNoon)}`;
}

function voiceDayRange(date: Date, label = voiceDayLabel(date)): QuickVoiceDateRange {
  const start = voiceDayStart(date);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end, label };
}

function voiceMonthRange(year: number, month: number, now: Date, label?: string): QuickVoiceDateRange {
  const start = new Date(year, month, 1);
  let end = new Date(year, month + 1, 1);
  if (year === now.getFullYear() && month === now.getMonth()) {
    end = voiceDayStart(now);
    end.setDate(end.getDate() + 1);
  }
  return {
    start,
    end,
    label: label || `${VOICE_MONTH_LABELS[month]} de ${year}`,
  };
}

function safeCalendarDate(year: number, month: number, day: number) {
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day ? date : undefined;
}

function inferredDayYear(day: number, month: number, now: Date) {
  const year = now.getFullYear();
  const candidate = safeCalendarDate(year, month, day);
  return candidate && candidate.getTime() > voiceDayStart(now).getTime() ? year - 1 : year;
}

function inferredMonthYear(month: number, now: Date) {
  return month > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear();
}

function normalizedYear(value: number | undefined) {
  if (value === undefined) return undefined;
  if (value >= 0 && value < 100) return value < 70 ? value + 2000 : value + 1900;
  return value;
}

function parseVoiceYearAfterMonth(tokens: Token[], monthIndex: number) {
  for (let index = monthIndex + 1; index < Math.min(tokens.length, monthIndex + 7); index += 1) {
    if (!/^(?:\d{2}|\d{4})$/.test(tokens[index].text)) continue;
    const bridge = tokens.slice(monthIndex + 1, index).map((token) => token.text);
    const dateBridge = bridge.every((word) => ['de', 'del', 'el', 'ano', 'anio'].includes(word) || /^\d{1,2}$/.test(word));
    if (dateBridge && (tokens[index].text.length === 4 || bridge.length > 0)) {
      return normalizedYear(Number(tokens[index].text));
    }
  }
  return undefined;
}

function parseVoiceMonthDate(text: string, now: Date): QuickVoiceDateRange | undefined {
  const words = normalizeWords(text);
  const tokens = tokenize(words);
  const relativeYear = /\b(?:ano pasado|ano anterior|el ano previo)\b/.test(words)
    ? now.getFullYear() - 1
    : /\b(?:este ano|ano actual)\b/.test(words)
      ? now.getFullYear()
      : undefined;
  for (let monthIndex = 0; monthIndex < tokens.length; monthIndex += 1) {
    const month = VOICE_MONTHS.get(tokens[monthIndex].text);
    if (month === undefined) continue;
    const year = parseVoiceYearAfterMonth(tokens, monthIndex) ?? relativeYear;
    const previousIsDe = ['de', 'del'].includes(tokens[monthIndex - 1]?.text || '');
    const dayBeforeIndex = monthIndex - (previousIsDe ? 2 : 1);
    const dayBefore = dayBeforeIndex >= 0 ? readOperand(tokens, dayBeforeIndex) : null;
    let day = dayBefore && dayBefore.value >= 1 && dayBefore.value <= 31 && dayBefore.nextIndex <= monthIndex
      ? Math.trunc(dayBefore.value)
      : undefined;

    if (day === undefined) {
      let dayAfterIndex = monthIndex + 1;
      if (['de', 'del', 'el', 'dia'].includes(tokens[dayAfterIndex]?.text || '')) dayAfterIndex += 1;
      const dayAfter = readOperand(tokens, dayAfterIndex);
      if (dayAfter && dayAfter.value >= 1 && dayAfter.value <= 31) day = Math.trunc(dayAfter.value);
    }

    if (day !== undefined) {
      const dateYear = year ?? inferredDayYear(day, month, now);
      const date = safeCalendarDate(dateYear, month, day);
      if (date) return voiceDayRange(date);
    }
    const monthYear = year ?? (month === now.getMonth() && /\b(?:pasado|pasada|anterior)\b/.test(words)
      ? now.getFullYear() - 1
      : inferredMonthYear(month, now));
    return voiceMonthRange(monthYear, month, now);
  }
  return undefined;
}

function parseVoiceNumericDate(text: string, now: Date): QuickVoiceDateRange | undefined {
  const match = /\b(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2,4}))?\b/.exec(text);
  if (!match) return undefined;
  let day = Number(match[1]);
  let month = Number(match[2]) - 1;
  if (month < 0 || month > 11) {
    const alternateDay = Number(match[2]);
    const alternateMonth = Number(match[1]) - 1;
    if (alternateMonth < 0 || alternateMonth > 11 || alternateDay < 1 || alternateDay > 31) return undefined;
    day = alternateDay;
    month = alternateMonth;
  }
  const explicitYear = normalizedYear(match[3] ? Number(match[3]) : undefined);
  const dateYear = explicitYear ?? inferredDayYear(day, month, now);
  const date = safeCalendarDate(dateYear, month, day);
  return date ? voiceDayRange(date) : undefined;
}

function parseVoiceDayOnly(text: string, now: Date): QuickVoiceDateRange | undefined {
  const words = normalizeWords(text);
  const tokens = tokenize(words);
  const dayIndex = tokens.findIndex((token) => token.text === 'dia');
  if (dayIndex < 0) return undefined;
  const candidate = readOperand(tokens, dayIndex + 1);
  if (!candidate || candidate.value < 1 || candidate.value > 31) return undefined;
  const day = Math.trunc(candidate.value);
  const previousMonthRequested = /\b(?:mes pasado|mes anterior|ultimo mes)\b/.test(words);
  const referenceMonth = previousMonthRequested
    ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
    : new Date(now.getFullYear(), now.getMonth(), 1);
  let year = referenceMonth.getFullYear();
  let month = referenceMonth.getMonth();
  let date = safeCalendarDate(year, month, day);
  if (!previousMonthRequested && date && date.getTime() > voiceDayStart(now).getTime()) {
    const previousMonth = new Date(year, month - 1, 1);
    year = previousMonth.getFullYear();
    month = previousMonth.getMonth();
    date = safeCalendarDate(year, month, day);
  }
  return date ? voiceDayRange(date) : undefined;
}

function parseVoiceDuration(tokens: Token[], now: Date): QuickVoiceDateRange | undefined {
  for (let index = 0; index < tokens.length; index += 1) {
    if (['ultimos', 'ultimas'].includes(tokens[index].text)) {
      const amount = readOperand(tokens, index + 1);
      if (!amount || !['dia', 'dias', 'jornada', 'jornadas'].includes(tokens[amount.nextIndex]?.text || '')) continue;
      const days = Math.trunc(amount.value);
      if (days < 1 || days > 366) continue;
      const start = voiceDayStart(now);
      start.setDate(start.getDate() - days + 1);
      const end = voiceDayStart(now);
      end.setDate(end.getDate() + 1);
      return { start, end, label: `los últimos ${days} días` };
    }
    if (tokens[index].text === 'hace') {
      const amount = readOperand(tokens, index + 1);
      if (!amount || !['dia', 'dias'].includes(tokens[amount.nextIndex]?.text || '')) continue;
      const daysAgo = Math.trunc(amount.value);
      if (daysAgo < 1 || daysAgo > 366) continue;
      const date = voiceDayStart(now);
      date.setDate(date.getDate() - daysAgo);
      return voiceDayRange(date, `hace ${daysAgo} ${daysAgo === 1 ? 'día' : 'días'}`);
    }
  }
  return undefined;
}

function parseVoiceWeekday(text: string, now: Date, weekStartsOn: 0 | 1): QuickVoiceDateRange | undefined {
  const words = normalizeWords(text);
  const tokens = tokenize(words);
  for (let index = 0; index < tokens.length; index += 1) {
    const weekday = VOICE_WEEKDAYS.get(tokens[index].text);
    if (weekday === undefined) continue;
    const context = tokens.slice(Math.max(0, index - 3), Math.min(tokens.length, index + 4)).map((token) => token.text).join(' ');
    const currentWeek = /\b(?:esta|este|actual|actualmente)\b/.test(context);
    const previousWeek = /\b(?:pasado|pasada|anterior|ultimo|ultima)\b/.test(context);
    const nextWeek = /\b(?:proximo|proxima|siguiente|viene|vienen)\b/.test(context);
    const today = voiceDayStart(now);
    let date = new Date(today);

    if (currentWeek) {
      const weekStart = startOfWeek(today, weekStartsOn);
      const delta = (weekday - weekStartsOn + 7) % 7;
      date = new Date(weekStart);
      date.setDate(date.getDate() + delta);
    } else {
      let delta = weekday - today.getDay();
      if (nextWeek && delta <= 0) delta += 7;
      else if (previousWeek && delta >= 0) delta -= 7;
      else if (!nextWeek && delta > 0) delta -= 7;
      date.setDate(date.getDate() + delta);
    }
    return voiceDayRange(date);
  }
  return undefined;
}

function parseVoiceDateRange(transcript: string, now: Date, weekStartsOn: 0 | 1): QuickVoiceDateRange {
  const normalized = normalizeText(transcript);
  const words = normalizeWords(normalized);
  const tokens = tokenize(words);
  const numericDate = parseVoiceNumericDate(normalized, now);
  if (numericDate) return numericDate;
  const monthDate = parseVoiceMonthDate(words, now);
  if (monthDate) return monthDate;
  const dayOnly = parseVoiceDayOnly(words, now);
  if (dayOnly) return dayOnly;

  if (/\b(?:anteayer|antier)\b/.test(words)) {
    const date = voiceDayStart(now);
    date.setDate(date.getDate() - 2);
    return voiceDayRange(date, 'anteayer');
  }
  if (/\b(?:ayer|anoche)\b/.test(words)) {
    const date = voiceDayStart(now);
    date.setDate(date.getDate() - 1);
    return voiceDayRange(date, 'ayer');
  }
  if (/\b(?:hoy|ahorita|el dia de hoy)\b/.test(words)) return voiceDayRange(now, 'hoy');

  const duration = parseVoiceDuration(tokens, now);
  if (duration) return duration;
  const weekday = parseVoiceWeekday(words, now, weekStartsOn);
  if (weekday) return weekday;

  const currentWeekStart = startOfWeek(now, weekStartsOn);
  if (/\b(?:semana pasada|semana anterior|ultima semana|la semana ultima)\b/.test(words)) {
    const end = new Date(currentWeekStart);
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    return { start, end, label: 'la semana pasada' };
  }
  if (/\b(?:esta semana|semana actual|lo que va de semana)\b/.test(words)) {
    const start = currentWeekStart;
    const end = voiceDayStart(now);
    end.setDate(end.getDate() + 1);
    return { start, end, label: 'esta semana' };
  }

  if (/\b(?:mes pasado|mes anterior|ultimo mes|el mes previo)\b/.test(words)) {
    const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return voiceMonthRange(previousMonth.getFullYear(), previousMonth.getMonth(), now, 'el mes pasado');
  }
  if (/\b(?:este mes|mes actual|lo que va del mes)\b/.test(words)) {
    return voiceMonthRange(now.getFullYear(), now.getMonth(), now, 'este mes');
  }
  if (/\b(?:ano pasado|ano anterior|el ano previo)\b/.test(words)) {
    const year = now.getFullYear() - 1;
    return { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1), label: `el año ${year}` };
  }
  if (/\b(?:este ano|ano actual|lo que va del ano)\b/.test(words)) {
    const start = new Date(now.getFullYear(), 0, 1);
    const end = voiceDayStart(now);
    end.setDate(end.getDate() + 1);
    return { start, end, label: `este año (${now.getFullYear()})` };
  }
  return voiceDayRange(now, 'hoy');
}

function hasVoiceSummaryRequest(normalized: string, words: string) {
  const question = /\b(?:cuanto|cuanta|cuantos|cuantas|cual|cuales)\b/.test(words)
    || /\b(?:como me fue|que tal me fue|que hice|que tal estuvo|que gaste|que me gaste|que pague|que gastos?|que ingresos?|que servicios?|que movimientos?|que viajes?|que carreras?|que recibi|que cobre)\b/.test(words);
  if (question) return true;

  const metric = /\b(?:servicio|servicios|viaje|viajes|carrera|carreras|movimiento|movimientos|registro|registros|ingreso|ingresos|gasto|gastos|ganancia|ganancias|monto|montos|dinero|plata|total|resumen|produccion)\b/.test(words);
  if (!metric) return false;
  const summaryCommand = /\b(?:resumen|resumeme|dame|dime|muestrame|mostrame|consultame|consulta|revisa|revisame|lista|indicame|cuentame)\b/.test(words);
  if (summaryCommand) return true;

  const hasNumericDate = /\b\d{1,2}[/.\-]\d{1,2}(?:[/.\-]\d{2,4})?\b/.test(normalized);
  const hasDatePeriod = /\b(?:hoy|ayer|anoche|antier|anteayer|semana|mes|ano|anio|dia|dias|ultimos|ultimas|pasado|pasada|actual|actualmente|lo que va)\b/.test(words)
    || words.split(' ').some((word) => VOICE_MONTHS.has(word) || VOICE_WEEKDAYS.has(word))
    || hasNumericDate;
  if (!hasDatePeriod) return false;
  const hasSpokenNumber = collectNumberCandidates(normalized).length > 0;
  const hasExplicitDurationPeriod = /\b(?:ultimos|ultimas|hace)\s+(?:\d+|[a-z]+(?:\s+y\s+[a-z]+)?)\s+(?:dias|jornadas)\b/.test(words);
  const hasExplicitCalendarDate = hasNumericDate
    || hasExplicitDurationPeriod
    || words.split(' ').some((word) => VOICE_MONTHS.has(word) || VOICE_WEEKDAYS.has(word))
    || /\bdia\s+(?:\d+|primer|primero|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|veinti\w+|treinta)\b/.test(words);
  return !hasSpokenNumber || hasExplicitCalendarDate;
}

function quickVoiceQueryFilterText(
  normalized: string,
  platformMatch?: PlatformMatch,
  paymentMatch?: ReturnType<typeof findPaymentMethod>,
) {
  const cleaned = removeRanges(normalized, [
    ...(platformMatch ? [platformMatch] : []),
    ...(paymentMatch ? [paymentMatch] : []),
  ]);
  return normalizeWords(cleaned).split(' ').filter((word) => word
    && !VOICE_QUERY_STOP_WORDS.has(word)
    && !VOICE_MONTHS.has(word)
    && !VOICE_WEEKDAYS.has(word)
    && NUMBER_WORDS[word] === undefined
    && !/^\d+$/.test(word)).join(' ').trim();
}

export function parseQuickVoiceIntent(
  transcript: string,
  settings: UserSettings,
  now = new Date(),
): QuickVoiceIntent | null {
  const normalized = normalizeText(transcript.trim());
  const words = normalizeWords(normalized);
  if (!words) return null;
  if (/\bhistorial\b/.test(words)) return { type: 'history' };
  if (!hasVoiceSummaryRequest(normalized, words)) return null;

  const platformMatch = findPlatformMatch(normalized, settings);
  const paymentMatch = findPaymentMethod(normalized, settings, platformMatch);
  const withoutQueryTargets = removeRanges(normalized, [
    ...(platformMatch ? [platformMatch] : []),
    ...(paymentMatch ? [paymentMatch] : []),
  ]);
  const scopeText = normalizeWords(withoutQueryTargets);
  const hasExpense = EXPENSE_TERMS.test(scopeText)
    || /\b(?:gasolina|combustible|nafta|tanqueo|tanquee|repostaje|peaje|toll|parqueadero|parking|estacionamiento|alimentacion|comida|mercado|mantenimiento|aceite|repuesto|llanta|taller)\b/.test(scopeText);
  const hasIncome = /\b(?:ingreso|ingresos|ingrese|ingresa|ingresaron|cobre|cobro|cobrado|recibi|recibo|recibieron|me\s+pagaron|pagaron|me\s+entro|entro|me\s+entra|entraron|me\s+cayo|gane|ganancia|ganancias|genere|produje|hice|recaude|facture|vendi|venta)\b/.test(scopeText);
  const hasServices = /\b(?:servicio|servicios|viaje|viajes|carrera|carreras|encomiendas?|envios?|entregas?)\b/.test(scopeText);
  const isNetQuery = /\b(?:neto|neta|libre|ganancia libre|me queda|me quedo|quedo)\b/.test(scopeText);
  const scope: QuickVoiceSummaryScope = hasExpense && hasIncome
    ? 'all'
    : hasExpense
      ? 'expense'
      : hasServices
        ? 'services'
        : isNetQuery
          ? 'net'
          : hasIncome
            ? 'income'
            : 'all';
  const filterText = quickVoiceQueryFilterText(normalized, platformMatch, paymentMatch);
  return {
    type: 'summary',
    dateRange: parseVoiceDateRange(normalized, now, settings.weekStartsOn),
    scope,
    platformId: platformMatch?.platformId,
    platformChoices: platformMatch?.options,
    paymentMethod: paymentMatch?.id,
    filterText: filterText || undefined,
  };
}
