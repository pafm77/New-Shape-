// Development branch only. No environment override or production fallback.
export const LOCAL_PROJECT_ID = 'demo-new-shape';
export const LOCAL_HOST = '127.0.0.1';
export const LOCAL_AUTH_PORT = 9099;
export const LOCAL_FIRESTORE_PORT = 8085;
export const LOCAL_DATABASE_ID = '(default)';
export const LOCAL_FIREBASE_CONFIG = Object.freeze({
  projectId: LOCAL_PROJECT_ID,
  apiKey: 'demo-new-shape-fake-api-key',
  appId: '1:1234567890:web:0000000000000000000000',
  authDomain: LOCAL_HOST,
});
export function requireLocalTestOrigin(origin: string): void {
  if (origin !== 'http://127.0.0.1:5173' && origin !== 'http://127.0.0.1:4173') {
    throw new Error('New Shape 2.0: ambiente de teste local obrigatório.');
  }
}
