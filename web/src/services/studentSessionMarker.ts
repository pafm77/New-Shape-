/**
 * Tells a student account session apart from a trainer session, with the
 * individual accounts switched on or off (a rollback leaves sessions behind).
 */
export const ACCOUNT_UID_KEY = 'newshape_account_uid';
export const NO_EMAIL_DOMAIN = '@sem-email.invalid'; // students without email

export function isAccountUser(user: { uid: string; email?: string | null } | null, rememberedUid: string | null): boolean {
  return Boolean(user && (user.uid === rememberedUid || user.email?.endsWith(NO_EMAIL_DOMAIN)));
}
