/**
 * Google ile giriş ve Firestore bulut senkronizasyonu.
 * Bu modül yalnızca ihtiyaç anında dinamik olarak yüklenir; ilk açılış paketini büyütmez.
 *
 * Giriş akışı: Google Identity Services (token modeli, popup) → Google access token →
 * Firebase Auth `signInWithCredential`. Böylece firebaseapp.com üzerindeki yardımcı alan adına
 * ve üçüncü taraf çerezlerine ihtiyaç duyulmaz; oturum yalnızca kendi alan adımızda saklanır.
 */
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';

const env = import.meta.env;

// Firebase web yapılandırması derleme sırasında ortam değişkenlerinden okunur (GitHub Actions değişkenleri / .env.local).
// Kaynak kodda anahtar tutulmaz; web yapılandırması istemciye açıktır ve Firestore kurallarıyla korunur.
const FIREBASE_CONFIG = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

const GOOGLE_CLIENT_ID = env.VITE_GOOGLE_CLIENT_ID;
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface CloudUser {
  uid: string;
  name: string;
  email: string;
  photo: string;
}

export interface CloudCell {
  title: string;
  cat: string;
  done: boolean;
}

export interface CloudWeekPayload {
  cells: Record<string, CloudCell>;
  updatedAt: number;
}

export interface CloudRawWeek {
  cells: unknown;
  updatedAt: number;
}

/* ---------- Google Identity Services (minimal tipler) ---------- */

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

interface GisOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    ux_mode?: 'popup' | 'redirect';
    callback: (response: GisTokenResponse) => void;
    error_callback?: (error: GisErrorResponse) => void;
  }): GisTokenClient;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GisOAuth2 } };
  }
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let gisPromise: Promise<void> | null = null;

function hasFirebaseConfig(): boolean {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
      FIREBASE_CONFIG.authDomain &&
      FIREBASE_CONFIG.projectId &&
      FIREBASE_CONFIG.appId &&
      FIREBASE_CONFIG.messagingSenderId,
  );
}

function ensureServices(): { auth: Auth; db: Firestore } {
  if (!app) {
    if (!hasFirebaseConfig()) throw new Error('Firebase yapılandırması eksik.');
    app = getApps()[0] ?? initializeApp(FIREBASE_CONFIG);
    auth = getAuth(app);
    db = getFirestore(app);
  }
  if (!auth || !db) throw new Error('Firebase servisleri başlatılamadı.');
  return { auth, db };
}

function mapUser(user: User): CloudUser {
  const email = user.email ?? '';
  const name = user.displayName?.trim() || (email ? email.split('@')[0] : 'Google kullanıcısı');
  return {
    uid: user.uid,
    name,
    email,
    photo: user.photoURL ?? '',
  };
}

/** Oturum durumunu dinlemeye başlar. */
export async function initAuth(onUser: (user: CloudUser | null) => void): Promise<void> {
  const services = ensureServices();
  onAuthStateChanged(services.auth, (user) => {
    onUser(user ? mapUser(user) : null);
  });
}

/** Google Identity Services betiğini yalnızca giriş gerektiğinde yükler. */
function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;

  gisPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-hafta-gis]');
    const script = existing ?? document.createElement('script');
    if (!existing) {
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.dataset.haftaGis = 'true';
    }

    const timer = window.setTimeout(() => {
      gisPromise = null;
      reject(Object.assign(new Error('Google girişi zaman aşımına uğradı.'), { code: 'auth/network-request-failed' }));
    }, 12_000);

    const onLoad = (): void => {
      window.clearTimeout(timer);
      if (window.google?.accounts?.oauth2) resolve();
      else {
        gisPromise = null;
        reject(Object.assign(new Error('Google Identity Services yüklenemedi.'), { code: 'auth/network-request-failed' }));
      }
    };
    const onError = (): void => {
      window.clearTimeout(timer);
      gisPromise = null;
      reject(Object.assign(new Error('Google girişi yüklenemedi.'), { code: 'auth/network-request-failed' }));
    };

    if (window.google?.accounts?.oauth2) {
      window.clearTimeout(timer);
      resolve();
      return;
    }
    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });
    if (!existing) document.head.append(script);
  });

  return gisPromise;
}

/** GIS betiğini önceden yükler; popup'ın tıklama anında beklemeden açılabilmesi için. */
export function preloadGoogleIdentity(): Promise<void> {
  return loadGis().catch(() => undefined);
}

/**
 * Google ile giriş: GIS token popup'ından alınan access token, Firebase kimlik bilgisine dönüştürülür.
 * Popup doğrudan tıklama işleyicisinden açılır; engellenirse anlaşılır bir hata döner.
 */
export async function signInWithGoogle(): Promise<void> {
  const services = ensureServices();
  if (!GOOGLE_CLIENT_ID) throw new Error('Google istemci kimliği yapılandırması eksik.');
  await loadGis();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new Error('Google Identity Services yüklenemedi.');

  await new Promise<void>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: 'openid email profile',
      ux_mode: 'popup',
      callback: (response) => {
        if (response.error || !response.access_token) {
          const code = response.error === 'access_denied' ? 'auth/popup-closed-by-user' : 'auth/gis-error';
          reject(Object.assign(new Error(response.error_description || response.error || 'Google girişi tamamlanamadı.'), { code }));
          return;
        }
        const credential = GoogleAuthProvider.credential(null, response.access_token);
        signInWithCredential(services.auth, credential).then(
          () => resolve(),
          (error: unknown) => reject(error),
        );
      },
      error_callback: (error) => {
        const type = error?.type ?? '';
        const code =
          type === 'popup_closed'
            ? 'auth/popup-closed-by-user'
            : type === 'popup_failed_to_open'
              ? 'auth/popup-blocked'
              : 'auth/gis-error';
        reject(Object.assign(new Error(error?.message || 'Google girişi tamamlanamadı.'), { code }));
      },
    });
    client.requestAccessToken({ prompt: 'select_account' });
  });
}

export async function signOutCloud(): Promise<void> {
  const services = ensureServices();
  await signOut(services.auth);
}

/** Kullanıcının tüm haftalarını Firestore'dan okur. */
export async function fetchCloudWeeks(uid: string): Promise<Record<string, CloudRawWeek>> {
  const services = ensureServices();
  const snapshot = await getDocs(collection(services.db, 'users', uid, 'weeks'));
  const result: Record<string, CloudRawWeek> = {};
  snapshot.forEach((docSnap) => {
    const data = docSnap.data() as { cells?: unknown; updatedAt?: unknown };
    let updatedAt = 0;
    const stamp = data.updatedAt;
    if (stamp instanceof Timestamp) updatedAt = stamp.toMillis();
    else if (typeof stamp === 'number') updatedAt = stamp;
    else if (typeof stamp === 'string') updatedAt = Date.parse(stamp) || 0;
    result[docSnap.id] = { cells: data.cells, updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0 };
  });
  return result;
}

/** Tek bir haftayı Firestore'a yazar. */
export async function pushCloudWeek(uid: string, weekKey: string, payload: CloudWeekPayload): Promise<void> {
  const services = ensureServices();
  await setDoc(doc(services.db, 'users', uid, 'weeks', weekKey), {
    cells: payload.cells,
    updatedAt: Timestamp.fromMillis(payload.updatedAt),
  });
}

/** Tek bir haftayı Firestore'dan siler. */
export async function removeCloudWeek(uid: string, weekKey: string): Promise<void> {
  const services = ensureServices();
  await deleteDoc(doc(services.db, 'users', uid, 'weeks', weekKey));
}
