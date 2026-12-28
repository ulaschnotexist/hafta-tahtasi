/**
 * Google ile giriş ve Firestore bulut senkronizasyonu.
 * Bu modül yalnızca ihtiyaç anında dinamik olarak yüklenir; ilk açılış paketini büyütmez.
 */
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithRedirect,
  getRedirectResult,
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

// Firebase web yapılandırması herkese açıktır; veriler Firestore güvenlik kurallarıyla korunur.
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAahzrjhR-UCUwSswEji7bSyvt4FG8OK8k',
  authDomain: 'hafta-tahtasi-a92aa.firebaseapp.com',
  projectId: 'hafta-tahtasi-a92aa',
  storageBucket: 'hafta-tahtasi-a92aa.firebasestorage.app',
  messagingSenderId: '876623067329',
  appId: '1:876623067329:web:67981fcadc038c410bfc40',
};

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

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let redirectError: string | null = null;
let redirectSignedIn = false;

function ensureServices(): { auth: Auth; db: Firestore } {
  if (!app) {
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

/** Oturum durumunu dinlemeye başlar; yönlendirme dönüşü varsa sonucu işler. */
export async function initAuth(onUser: (user: CloudUser | null) => void): Promise<void> {
  const services = ensureServices();
  redirectError = null;
  redirectSignedIn = false;
  try {
    const result = await getRedirectResult(services.auth);
    if (result?.user) redirectSignedIn = true;
  } catch (error) {
    redirectError = getAuthErrorCode(error);
    onUser(null);
  }
  onAuthStateChanged(services.auth, (user) => {
    onUser(user ? mapUser(user) : null);
  });
}

/**
 * Google ile giriş: popup engellerine ve üçüncü taraf çerez kısıtlarına takılmamak için
 * güvenilir tam sayfa yönlendirme akışını kullanır. Dönüşte getRedirectResult oturumu tamamlar.
 */
export async function signInWithGoogle(): Promise<void> {
  const services = ensureServices();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithRedirect(services.auth, provider);
}

export async function signOutCloud(): Promise<void> {
  const services = ensureServices();
  await signOut(services.auth);
}

export function takeRedirectError(): string | null {
  const value = redirectError;
  redirectError = null;
  return value;
}

/** Sayfa, Google yönlendirmesinden yeni bir oturumla mı döndü? */
export function takeRedirectSignIn(): boolean {
  const value = redirectSignedIn;
  redirectSignedIn = false;
  return value;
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

function getAuthErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
}
