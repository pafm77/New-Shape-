/**
 * Individual student accounts are off unless VITE_STUDENT_AUTH_URL is set.
 * With it unset, nothing in the app changes.
 */
export const STUDENT_AUTH_URL: string = import.meta.env.VITE_STUDENT_AUTH_URL || '';

const STUDIO_KEY = 'newshape_account_pt';

export type AccountEntry = { studio: string; mode: 'login' | 'activate' | 'register'; secret: string };

/** Which account screen this address asks for, or null for the current behaviour. */
export function accountEntry(): AccountEntry | null {
  if (!STUDENT_AUTH_URL) return null;
  const path = window.location.pathname.toLowerCase();
  const search = new URLSearchParams(window.location.search);
  const fromUrl = search.get('pt')?.trim() || '';
  const secret = new URLSearchParams(window.location.hash.slice(1));
  if (path.startsWith('/aluno/convite') && fromUrl) {
    const register = secret.get('r');
    return { studio: fromUrl, mode: register ? 'register' : 'activate', secret: register || secret.get('c') || '' };
  }
  if (path.startsWith('/aluno/entrar') && fromUrl) return { studio: fromUrl, mode: 'login', secret: '' };
  // A device that already signed in this way opens the app on its account.
  const saved = localStorage.getItem(STUDIO_KEY) || '';
  if (saved && !search.get('code') && (path === '/' || path.startsWith('/aluno'))) {
    return { studio: saved, mode: 'login', secret: '' };
  }
  return null;
}

export function rememberAccountStudio(studio: string): void {
  localStorage.setItem(STUDIO_KEY, studio);
  // The invite secret must not stay in the address bar or the history.
  window.history.replaceState(null, '', `/aluno/entrar?pt=${encodeURIComponent(studio)}`);
}
