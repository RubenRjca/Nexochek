export const CUSTOMER_REVIEW_MIN_LENGTH = 20;
export const CUSTOMER_REVIEW_MAX_LENGTH = 500;

export interface CustomerReview {
  id: string;
  author_name: string;
  rating: number;
  content: string;
  created_at: string;
}

const blockedReviewTerms = [
  'puta', 'puto', 'putas', 'putos', 'mierda', 'cagada', 'cagar', 'joder', 'jodido', 'jodida',
  'cabron', 'cabrona', 'cabrones', 'pendejo', 'pendeja', 'pendejos', 'pendejas', 'culero', 'culera',
  'verga', 'vergazo', 'chingada', 'chingar', 'chingado', 'hijueputa', 'hijueputas', 'malparido',
  'malparida', 'malparidos', 'gonorrea', 'marica', 'marico', 'maricon', 'mamahuevo', 'mamaguevo', 'mamagueva',
  'imbecil', 'imbeciles', 'idiota', 'idiotas', 'estupido', 'estupida', 'estupidos', 'estupidas',
  'tarado', 'tarada', 'zorra', 'perra', 'huevon', 'huevona', 'huevones', 'weon', 'weona', 'gilipollas',
  'pelotudo', 'boludo', 'fuck', 'fucking', 'fucked', 'shit', 'bullshit', 'bitch',
  'bitches', 'asshole', 'assholes', 'bastard', 'bastards', 'moron', 'morons', 'idiot', 'idiots',
  'stupid', 'dumbass', 'dick', 'dickhead', 'cock', 'cunt', 'whore', 'slut', 'motherfucker',
  'nigger', 'faggot', 'retard', 'retarded',
];

export function normalizeCustomerReview(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

function reviewSearchText(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/7/g, 't')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function validateCustomerReview(rating: number, value: string): string | null {
  const content = normalizeCustomerReview(value);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return 'Elige una calificación de una a cinco estrellas.';
  if (content.length < CUSTOMER_REVIEW_MIN_LENGTH) return `Escribe al menos ${CUSTOMER_REVIEW_MIN_LENGTH} caracteres para compartir una experiencia útil.`;
  if (content.length > CUSTOMER_REVIEW_MAX_LENGTH) return `La reseña puede tener hasta ${CUSTOMER_REVIEW_MAX_LENGTH} caracteres.`;
  if (!/\p{L}/u.test(content)) return 'Cuéntanos tu experiencia con palabras.';
  if (/<\/?[a-z][^>]*>/i.test(content)) return 'No incluyas etiquetas ni código en la reseña.';
  if (/(https?:\/\/|www\.)/i.test(content) || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(content)
    || /\b[a-z0-9-]+\.(?:com|net|org|io|app|co)(?:\/|\b)/i.test(content)) {
    return 'No incluyas enlaces ni direcciones de correo en la reseña.';
  }
  if (content.replace(/\D/g, '').length >= 8) return 'No incluyas números de teléfono ni otros datos personales.';

  const searchable = reviewSearchText(content);
  const words = new Set(searchable.split(' '));
  if (/(^|[^\p{L}])coño([^\p{L}]|$)/iu.test(content) || blockedReviewTerms.some((term) => term.includes(' ')
    ? searchable.includes(term)
    : words.has(term))) {
    return 'La reseña no puede contener groserías ni insultos.';
  }
  if (/(.)\1{7,}/u.test(searchable)) return 'Revisa el texto: evita repeticiones y comparte una experiencia clara.';
  return null;
}

export function parseCustomerReviews(value: unknown): CustomerReview[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const row = entry as Record<string, unknown>;
    const rating = Number(row.rating);
    if (typeof row.id !== 'string' || typeof row.author_name !== 'string'
      || typeof row.content !== 'string' || typeof row.created_at !== 'string'
      || !Number.isInteger(rating) || rating < 1 || rating > 5) return [];
    return [{ id: row.id, author_name: row.author_name, rating, content: row.content, created_at: row.created_at }];
  });
}
