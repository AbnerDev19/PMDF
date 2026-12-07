import { getApps, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';

export const usingEmulators = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true';

const productionConfig = {
  apiKey: String(import.meta.env.VITE_FIREBASE_API_KEY ?? '').trim(),
  authDomain: String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim(),
  projectId: String(import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '').trim(),
  appId: String(import.meta.env.VITE_FIREBASE_APP_ID ?? '').trim(),
};

function configure(): { auth: Auth | null; db: Firestore | null; configured: boolean } {
  const config = usingEmulators
    ? {
        apiKey: 'demo-meu-foco-pmdf-key',
        authDomain: 'demo-meu-foco-pmdf.firebaseapp.com',
        projectId: 'demo-meu-foco-pmdf',
        appId: '1:123456789:web:demo-meu-foco-pmdf',
      }
    : productionConfig;

  if (!Object.values(config).every(Boolean)) return { auth: null, db: null, configured: false };

  try {
    const name = usingEmulators ? 'meu-foco-emulator' : 'meu-foco';
    const existing = getApps().find(app => app.name === name);
    const app = existing ?? initializeApp(config, name);
    const nextAuth = getAuth(app);
    const nextDb = getFirestore(app);
    // Avoid reconnecting already-configured instances during Vite hot reload.
    if (usingEmulators && !existing) {
      connectAuthEmulator(nextAuth, 'http://127.0.0.1:9099');
      connectFirestoreEmulator(nextDb, '127.0.0.1', 8080);
    }
    return { auth: nextAuth, db: nextDb, configured: true };
  } catch {
    // A missing/invalid setup must render the setup screen, not crash the module.
    return { auth: null, db: null, configured: false };
  }
}

const configured = configure();
export const auth = configured.auth;
export const db = configured.db;
export const firebaseConfigured = configured.configured;

export async function signInWithGoogle(): Promise<void> {
  if (!auth) throw new Error('O Firebase ainda não foi configurado neste site.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  // Keep this call directly attached to a user click. Redirect needs a separate
  // same-origin auth proxy when the application is hosted outside Firebase.
  await signInWithPopup(auth, provider);
}

export async function signOutUser(): Promise<void> {
  if (auth) await signOut(auth);
}

export function humanizeFirebaseError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : '';
  const messages: Record<string, string> = {
    'auth/popup-blocked': 'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.',
    'auth/popup-closed-by-user': 'O login foi fechado antes de terminar. Você pode tentar novamente.',
    'auth/cancelled-popup-request': 'Já existe uma janela de login aberta. Conclua o login nessa janela.',
    'auth/unauthorized-domain': 'Este endereço ainda precisa ser autorizado no Firebase Authentication.',
    'auth/operation-not-allowed': 'O login com Google ainda precisa ser ativado no Firebase Authentication.',
    'auth/network-request-failed': 'Não foi possível conectar ao login. Confira sua conexão e tente novamente.',
    'auth/too-many-requests': 'Houve muitas tentativas de login. Aguarde um pouco e tente novamente.',
    'auth/invalid-api-key': 'Confira a configuração web do Firebase deste site.',
    'auth/user-disabled': 'Esta conta está desativada. Entre em contato com o responsável pelo projeto.',
    'permission-denied': 'Sua conta não tem acesso a estes estudos. Confira a autorização da conta no Firebase.',
    'unauthenticated': 'Sua sessão terminou. Entre novamente para acessar seus estudos.',
    'unavailable': 'Não foi possível confirmar a conexão com o banco. Tente novamente quando estiver online.',
    'failed-precondition': 'O banco precisa de uma configuração adicional. Confira as regras e os índices do Firebase.',
    'aborted': 'Os dados mudaram durante esta alteração. Atualize a página e tente novamente.',
    'resource-exhausted': 'O limite de uso do banco foi atingido. Confira o projeto Firebase antes de tentar novamente.',
    'deadline-exceeded': 'O banco demorou para responder. Confira sua conexão e tente novamente.',
  };
  if (messages[code]) return messages[code];
  if (code.startsWith('firestore/') && messages[code.slice('firestore/'.length)]) return messages[code.slice('firestore/'.length)];
  if (error instanceof Error && (error.name === 'StudyValidationError' || error.name === 'StudyAccessError')) return error.message;
  if (!firebaseConfigured) return 'O Firebase ainda não foi configurado neste site.';
  return 'Não foi possível concluir a operação. Confira sua conexão e tente novamente.';
}
