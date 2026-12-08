import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

let cachedAuth: Auth | null = null;
let cachedProvider: GoogleAuthProvider | null = null;
let initError: Error | null = null;

function ensureFirebaseAuth(): { auth: Auth; provider: GoogleAuthProvider } {
  if (cachedAuth && cachedProvider) {
    return { auth: cachedAuth, provider: cachedProvider };
  }
  if (initError) {
    throw initError;
  }
  try {
    if (!firebaseConfig || !firebaseConfig.apiKey || !firebaseConfig.projectId) {
      throw new Error('Konfigurasi Firebase Auth belum tersedia.');
    }
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    cachedAuth = getAuth(app);
    cachedProvider = new GoogleAuthProvider();
    for (const scope of SCOPES) {
      cachedProvider.addScope(scope);
    }
    return { auth: cachedAuth, provider: cachedProvider };
  } catch (err) {
    initError = err instanceof Error ? err : new Error('Gagal inisialisasi Firebase Auth.');
    throw initError;
  }
}

let isSigningIn = false;
// Store access token strictly in JS memory (never in localStorage or sessionStorage).
let cachedAccessToken: string | null = null;

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
): () => void {
  try {
    const { auth } = ensureFirebaseAuth();
    return onAuthStateChanged(auth, (user: User | null) => {
      if (user) {
        if (cachedAccessToken) {
          onAuthSuccess?.(user, cachedAccessToken);
        } else if (!isSigningIn) {
          cachedAccessToken = null;
          onAuthFailure?.();
        }
      } else {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    });
  } catch {
    onAuthFailure?.();
    return () => {};
  }
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  const { auth, provider } = ensureFirebaseAuth();
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal memperoleh token akses Google Sheets dari Firebase Auth.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function getGoogleAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
}

export async function googleSignOut(): Promise<void> {
  try {
    const { auth } = ensureFirebaseAuth();
    await auth.signOut();
  } finally {
    cachedAccessToken = null;
  }
}
