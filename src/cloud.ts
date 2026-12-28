/**
 * Google ile giriş ve Firestore bulut senkronizasyonu.
 * Bu modül yalnızca ihtiyaç anında dinamik olarak yüklenir; ilk açılış paketini büyütmez.
 *
 * Giriş akışı: Google Identity Services (token modeli, popup) → Google access token →
 * Firebase Auth `signInWithCredential`. Böylece firebaseapp.com üzerindeki yardımcı alan adına
 * ve üçüncü taraf çerezlerine ihtiyaç duyulmaz; oturum yalnızca kendi alan adımızda saklanır.
 */
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAndroidBridge, type WeekKitAndroidBridge } from './android-bridge';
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
  updateDoc,
  onSnapshot,
  query,
  where,
  runTransaction,
  arrayUnion,
  arrayRemove,
  deleteField,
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
  note?: string;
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
  if (getAndroidBridge()) return Promise.resolve();
  return loadGis().catch(() => undefined);
}

/** Android uygulamasında yerel Google hesap seçiciyle ID belirteci alır. */
function signInWithAndroidGoogle(bridge: WeekKitAndroidBridge, services: { auth: Auth; db: Firestore }): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      finish();
      reject(Object.assign(new Error('Google girişi zaman aşımına uğradı.'), { code: 'auth/network-request-failed' }));
    }, 120_000);
    const handler = (idToken: string | null, error: string | null): void => {
      if (settled) return;
      finish();
      if (error || !idToken) {
        const code = error === 'auth/no-google-account'
          ? 'auth/no-google-account'
          : error === 'auth/popup-closed-by-user'
            ? 'auth/popup-closed-by-user'
            : 'auth/gis-error';
        reject(Object.assign(new Error(error || 'Google girişi tamamlanamadı.'), { code }));
        return;
      }
      const credential = GoogleAuthProvider.credential(idToken);
      signInWithCredential(services.auth, credential).then(
        () => resolve(),
        (err: unknown) => reject(err),
      );
    };
    const finish = (): void => {
      settled = true;
      window.clearTimeout(timer);
      if (window.__weekkitAndroidAuth === handler) window.__weekkitAndroidAuth = undefined;
    };
    window.__weekkitAndroidAuth = handler;
    try {
      bridge.signInWithGoogle();
    } catch (err) {
      finish();
      reject(Object.assign(new Error('Google girişi başlatılamadı.'), { code: 'auth/gis-error' }));
    }
  });
}

/**
 * Google ile giriş: GIS token popup'ından alınan access token, Firebase kimlik bilgisine dönüştürülür.
 * Popup doğrudan tıklama işleyicisinden açılır; engellenirse anlaşılır bir hata döner.
 */
export async function signInWithGoogle(): Promise<void> {
  const services = ensureServices();
  const androidBridge = getAndroidBridge();
  if (androidBridge) {
    await signInWithAndroidGoogle(androidBridge, services);
    return;
  }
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

/* ------------------------------------------------------------------ */
/* Paylaşımlı haftalar                                                 */
/* ------------------------------------------------------------------ */

export type ShareRole = 'owner' | 'editor' | 'viewer';
export type ShareLinkRole = 'viewer' | 'editor';

export interface SharedMember {
  uid: string;
  role: ShareRole;
  name: string;
  email: string;
  photo: string;
  joinedAt: number;
}

export interface CloudSharedWeek {
  id: string;
  ownerUid: string;
  /** Tarihli hafta için pazartesi anahtarı (YYYY-MM-DD); tarihsiz genel hafta için boş dize. */
  weekKey: string;
  /** Paylaşımın görünen adı; boş haftalarda serbestçe değiştirilebilir. */
  title: string;
  cells: Record<string, CloudCell>;
  updatedAt: number;
  createdAt: number;
  linkRole: ShareLinkRole;
  linkEnabled: boolean;
  memberUids: string[];
  roles: Record<string, ShareRole>;
  members: Record<string, SharedMember>;
  updatedBy: string;
}

export interface CreateSharedWeekInput {
  owner: CloudUser;
  weekKey: string;
  title: string;
  cells: Record<string, CloudCell>;
  linkRole: ShareLinkRole;
}

export interface JoinSharedWeekResult {
  week: CloudSharedWeek;
  joined: boolean;
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Date.parse(value) || 0;
  return 0;
}

function normalizeRole(value: unknown): ShareRole | null {
  return value === 'owner' || value === 'editor' || value === 'viewer' ? value : null;
}

function normalizeLinkRole(value: unknown): ShareLinkRole {
  return value === 'editor' ? 'editor' : 'viewer';
}

function normalizeSharedWeek(id: string, raw: unknown): CloudSharedWeek {
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const memberUids = Array.isArray(data.memberUids)
    ? data.memberUids.filter((uid): uid is string => typeof uid === 'string')
    : [];

  const roles: Record<string, ShareRole> = {};
  const rolesRaw = (typeof data.roles === 'object' && data.roles !== null ? data.roles : {}) as Record<string, unknown>;
  for (const [uid, role] of Object.entries(rolesRaw)) {
    const normalized = normalizeRole(role);
    if (normalized) roles[uid] = normalized;
  }

  const rawMembers = (typeof data.members === 'object' && data.members !== null ? data.members : {}) as Record<string, unknown>;
  const members: Record<string, SharedMember> = {};
  for (const [uid, rawMember] of Object.entries(rawMembers)) {
    if (typeof rawMember !== 'object' || rawMember === null) continue;
    const m = rawMember as Record<string, unknown>;
    const role = normalizeRole(m.role) ?? roles[uid] ?? 'viewer';
    members[uid] = {
      uid: typeof m.uid === 'string' ? m.uid : uid,
      role,
      name: typeof m.name === 'string' && m.name.trim() ? m.name.trim().slice(0, 120) : 'Google kullanıcısı',
      email: typeof m.email === 'string' ? m.email.slice(0, 200) : '',
      photo: typeof m.photo === 'string' ? m.photo.slice(0, 600) : '',
      joinedAt: toMillis(m.joinedAt),
    };
  }
  // Kurallar tutarlılığı garanti eder; yine de her üyenin rolü ve profili olsun.
  for (const uid of memberUids) {
    if (!roles[uid]) roles[uid] = members[uid]?.role ?? 'viewer';
    if (!members[uid]) {
      members[uid] = { uid, role: roles[uid], name: 'Google kullanıcısı', email: '', photo: '', joinedAt: 0 };
    }
  }

  const cells = (typeof data.cells === 'object' && data.cells !== null ? data.cells : {}) as Record<string, CloudCell>;

  return {
    id,
    ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
    weekKey: typeof data.weekKey === 'string' ? data.weekKey : '',
    title: typeof data.title === 'string' ? data.title.trim().slice(0, 60) : '',
    cells,
    updatedAt: toMillis(data.updatedAt),
    createdAt: toMillis(data.createdAt),
    linkRole: normalizeLinkRole(data.linkRole),
    linkEnabled: data.linkEnabled === true,
    memberUids,
    roles,
    members,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy.slice(0, 80) : '',
  };
}

/** Tahmin edilemeyen, URL güvenli paylaşım kimliği üretir (18 rastgele bayt → 24 karakter base64url). */
function makeShareId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function sharedWeekRef(shareId: string) {
  const services = ensureServices();
  return doc(services.db, 'sharedWeeks', shareId);
}

/** Kullanıcının sahip olduğu veya üyesi olduğu paylaşımlı haftaları canlı dinler. */
export function subscribeMySharedWeeks(
  uid: string,
  onData: (weeks: Record<string, CloudSharedWeek>) => void,
  onError: (error: unknown) => void,
): () => void {
  const services = ensureServices();
  const q = query(collection(services.db, 'sharedWeeks'), where('memberUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const weeks: Record<string, CloudSharedWeek> = {};
      snapshot.forEach((docSnap) => {
        weeks[docSnap.id] = normalizeSharedWeek(docSnap.id, docSnap.data());
      });
      onData(weeks);
    },
    (error) => onError(error),
  );
}

/** Yeni bir paylaşımlı hafta oluşturur; sahibi otomatik olarak tek üyedir. */
export async function createSharedWeek(input: CreateSharedWeekInput): Promise<CloudSharedWeek> {
  const services = ensureServices();
  const id = makeShareId();
  const now = Timestamp.now();
  const owner = input.owner;
  const payload = {
    ownerUid: owner.uid,
    weekKey: input.weekKey,
    title: input.title.trim().slice(0, 60) || 'Paylaşımlı hafta',
    cells: input.cells,
    updatedAt: now,
    createdAt: now,
    linkRole: input.linkRole,
    linkEnabled: true,
    memberUids: [owner.uid],
    roles: { [owner.uid]: 'owner' },
    members: {
      [owner.uid]: {
        uid: owner.uid,
        role: 'owner',
        name: owner.name,
        email: owner.email,
        photo: owner.photo,
        joinedAt: now,
      },
    },
    updatedBy: owner.name.slice(0, 80),
  };
  await setDoc(doc(services.db, 'sharedWeeks', id), payload);
  return normalizeSharedWeek(id, payload);
}

/**
 * Bağlantıyı açan girişli kullanıcıyı paylaşıma ekler. Kullanıcı zaten üyeyse dokunmaz.
 * Yeni üyenin rolü, paylaşımın o andaki bağlantı izninden (viewer/editor) gelir.
 */
export async function joinSharedWeek(
  shareId: string,
  profile: { name: string; email: string; photo: string },
): Promise<JoinSharedWeekResult> {
  const services = ensureServices();
  const uid = services.auth.currentUser?.uid;
  if (!uid) {
    throw Object.assign(new Error('Paylaşımlı haftaya katılmak için giriş yapmalısın.'), { code: 'auth/required' });
  }
  const ref = doc(services.db, 'sharedWeeks', shareId);

  return runTransaction(services.db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) {
      throw Object.assign(new Error('Paylaşım bulunamadı.'), { code: 'share/not-found' });
    }
    const raw = snap.data() as Record<string, unknown>;
    const memberUids = Array.isArray(raw.memberUids)
      ? raw.memberUids.filter((value): value is string => typeof value === 'string')
      : [];
    if (memberUids.includes(uid)) {
      return { week: normalizeSharedWeek(shareId, raw), joined: false };
    }
    if (raw.linkEnabled !== true) {
      throw Object.assign(new Error('Bu bağlantı yeni katılımlara kapatılmış.'), { code: 'share/link-disabled' });
    }
    const role: ShareLinkRole = raw.linkRole === 'editor' ? 'editor' : 'viewer';
    const now = Timestamp.now();
    const member = {
      uid,
      role,
      name: profile.name.slice(0, 120),
      email: profile.email.slice(0, 200),
      photo: profile.photo.slice(0, 600),
      joinedAt: now,
    };
    const roles = (typeof raw.roles === 'object' && raw.roles !== null ? raw.roles : {}) as Record<string, unknown>;
    const members = (typeof raw.members === 'object' && raw.members !== null ? raw.members : {}) as Record<string, unknown>;

    transaction.update(ref, {
      memberUids: arrayUnion(uid),
      [`roles.${uid}`]: role,
      [`members.${uid}`]: member,
    });

    const updated = {
      ...raw,
      memberUids: [...memberUids, uid],
      roles: { ...roles, [uid]: role },
      members: { ...members, [uid]: member },
    };
    return { week: normalizeSharedWeek(shareId, updated), joined: true };
  });
}

/** Paylaşımlı haftanın hücrelerini yazar (sahip ve düzenleyiciler). */
export async function updateSharedWeekCells(
  shareId: string,
  cells: Record<string, CloudCell>,
  updatedAt: number,
  updatedBy: string,
): Promise<void> {
  await updateDoc(sharedWeekRef(shareId), {
    cells,
    updatedAt: Timestamp.fromMillis(updatedAt),
    updatedBy: updatedBy.slice(0, 80),
  });
}

/** Sahip: paylaşımın görünen adını değiştirir (boş haftalarda serbest ad, tarihli haftalarda özel başlık). */
export async function updateShareTitle(shareId: string, title: string): Promise<void> {
  await updateDoc(sharedWeekRef(shareId), { title: title.trim().slice(0, 60) });
}

/** Sahip: bağlantının yeni katılımcılara vereceği izni ve bağlantının açık olup olmadığını değiştirir. */
export async function updateShareLinkSettings(
  shareId: string,
  settings: { linkRole?: ShareLinkRole; linkEnabled?: boolean },
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (settings.linkRole) patch.linkRole = settings.linkRole;
  if (typeof settings.linkEnabled === 'boolean') patch.linkEnabled = settings.linkEnabled;
  if (Object.keys(patch).length === 0) return;
  await updateDoc(sharedWeekRef(shareId), patch);
}

/** Sahip: mevcut bir üyenin rolünü görüntüleme/düzenleme olarak değiştirir. */
export async function updateShareMemberRole(shareId: string, memberUid: string, role: ShareLinkRole): Promise<void> {
  await updateDoc(sharedWeekRef(shareId), {
    [`roles.${memberUid}`]: role,
    [`members.${memberUid}.role`]: role,
  });
}

/** Üye: sahibi olmadığı bir paylaşımdan kendi isteğiyle ayrılır (yalnızca kendi kaydını siler). */
export async function leaveSharedWeek(shareId: string): Promise<void> {
  const services = ensureServices();
  const uid = services.auth.currentUser?.uid;
  if (!uid) {
    throw Object.assign(new Error('Paylaşımdan ayrılmak için giriş yapmalısın.'), { code: 'auth/required' });
  }
  const ref = doc(services.db, 'sharedWeeks', shareId);
  await runTransaction(services.db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return;
    const raw = snap.data() as Record<string, unknown>;
    if (raw.ownerUid === uid) {
      throw Object.assign(new Error('Sahip paylaşımdan ayrılamaz; paylaşımı silebilir.'), { code: 'share/owner-cannot-leave' });
    }
    const memberUids = Array.isArray(raw.memberUids)
      ? raw.memberUids.filter((value): value is string => typeof value === 'string')
      : [];
    if (!memberUids.includes(uid)) return;
    const nextUids = memberUids.filter((value) => value !== uid);
    const roles = { ...((typeof raw.roles === 'object' && raw.roles !== null ? raw.roles : {}) as Record<string, unknown>) };
    const members = { ...((typeof raw.members === 'object' && raw.members !== null ? raw.members : {}) as Record<string, unknown>) };
    delete roles[uid];
    delete members[uid];
    if (nextUids.length === 0) {
      transaction.delete(ref);
      return;
    }
    transaction.update(ref, { memberUids: nextUids, roles, members });
  });
}

/** Sahip: bir üyeyi paylaşımdan çıkarır. */
export async function removeShareMember(shareId: string, memberUid: string): Promise<void> {
  await updateDoc(sharedWeekRef(shareId), {
    memberUids: arrayRemove(memberUid),
    [`roles.${memberUid}`]: deleteField(),
    [`members.${memberUid}`]: deleteField(),
  });
}

/** Sahip: paylaşımı tamamen siler (kişisel hafta kopyası silinmez). */
export async function deleteSharedWeek(shareId: string): Promise<void> {
  await deleteDoc(sharedWeekRef(shareId));
}
