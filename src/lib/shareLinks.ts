export const APP_SHARE_ORIGIN = 'https://nexochek.vercel.app';

/** Keep all account referral shares on the public production origin. */
export function createReferralShareUrl(referralCode?: string | null) {
  const invitation = new URL('/registro', APP_SHARE_ORIGIN);
  const normalizedCode = referralCode?.trim().toUpperCase().slice(0, 17);
  if (normalizedCode) invitation.searchParams.set('ref', normalizedCode);
  return invitation.toString();
}
