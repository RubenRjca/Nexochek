const DISPOSABLE_EMAIL_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  '1secmail.com',
  '1secmail.net',
  '1secmail.org',
  '1secmail.xyz',
  'burnermail.io',
  'burner.kiwi',
  'cool.fr.nf',
  'dispostable.com',
  'emailondeck.com',
  'fakeinbox.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'maildrop.cc',
  'mailinator.com',
  'mailinator.net',
  'mailinator.org',
  'mailinator2.com',
  'mintemail.com',
  'moakt.com',
  'nada.email',
  'sharklasers.com',
  'temp-mail.io',
  'temp-mail.org',
  'tempail.com',
  'tempmail.com',
  'tempmail.net',
  'throwawaymail.com',
  'trashmail.com',
  'trashmail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

/** Basic client-side guard; the Auth database trigger applies the same policy server-side. */
export function isDisposableEmail(email: string) {
  const domain = email.trim().toLowerCase().split('@').slice(-1)[0]?.replace(/\.+$/, '') || '';
  if (!domain) return false;
  return [...DISPOSABLE_EMAIL_DOMAINS].some((blocked) => domain === blocked || domain.endsWith(`.${blocked}`));
}

export const DISPOSABLE_EMAIL_ERROR = 'Usa un correo permanente para crear tu cuenta. No se aceptan direcciones temporales o desechables.';
