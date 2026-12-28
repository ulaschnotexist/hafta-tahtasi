import type { CloudUser } from './cloud';

export interface LocalProfile {
  name: string;
  /** Data URL of an uploaded photo, or '' to use the account photo / initials. */
  photo: string;
  /** Avatar colour used when no photo is available. */
  color: string;
}

export const PROFILE_COLORS: { id: string; value: string }[] = [
  { id: 'pink', value: '#ea8fae' },
  { id: 'yellow', value: '#f4be3f' },
  { id: 'orange', value: '#e75a2c' },
  { id: 'blue', value: '#3e8fdb' },
  { id: 'green', value: '#55a276' },
  { id: 'lilac', value: '#b7a3e0' },
];

const PROFILE_KEY = 'weekkit:profile:v1';
const ACCOUNT_KEY = 'weekkit:account:v1';
const DEFAULT_PROFILE: LocalProfile = { name: '', photo: '', color: 'pink' };

/**
 * Oturum açıkken hesap bilgisinin küçük bir kopyasını saklar.
 * Ana sayfa ve rehber gibi Firebase yüklemeyen hafif sayfalar başlıkta ad/avatar göstermek için bunu okur.
 * Giriş yapılmadığında veya çıkışta silinir.
 */
export function cacheAccount(user: CloudUser | null): void {
  try {
    if (user) {
      localStorage.setItem(
        ACCOUNT_KEY,
        JSON.stringify({ uid: user.uid, name: user.name, email: user.email, photo: user.photo }),
      );
    } else {
      localStorage.removeItem(ACCOUNT_KEY);
    }
  } catch {
    /* storage kapalıysa yoksay */
  }
}

export function readCachedAccount(): CloudUser | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<CloudUser>;
    if (typeof data.uid !== 'string' || !data.uid) return null;
    return {
      uid: data.uid,
      name: typeof data.name === 'string' ? data.name : '',
      email: typeof data.email === 'string' ? data.email : '',
      photo: typeof data.photo === 'string' ? data.photo : '',
    };
  } catch {
    return null;
  }
}

export function loadLocalProfile(): LocalProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const data = JSON.parse(raw) as Partial<LocalProfile>;
    const color = PROFILE_COLORS.some((c) => c.id === data.color) ? (data.color as string) : DEFAULT_PROFILE.color;
    const photo = typeof data.photo === 'string' && data.photo.startsWith('data:image/') ? data.photo : '';
    return {
      name: typeof data.name === 'string' ? data.name.slice(0, 40) : '',
      photo,
      color,
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveLocalProfile(profile: LocalProfile): void {
  try {
    localStorage.setItem(
      PROFILE_KEY,
      JSON.stringify({ name: profile.name.slice(0, 40), photo: profile.photo, color: profile.color }),
    );
  } catch {
    /* storage kapalıysa yoksay */
  }
}

/** Yerel profilde ad/fotoğraf seçildiyse hesap bilgisinin üzerine yazar. */
export function applyLocalProfile(user: CloudUser, profile: LocalProfile = loadLocalProfile()): CloudUser {
  const name = profile.name.trim();
  return {
    ...user,
    name: name || user.name,
    photo: profile.photo || user.photo,
  };
}

export function profileInitial(name: string, fallback = 'W'): string {
  const raw = (name || '').trim();
  if (!raw) return fallback;
  return (Array.from(raw)[0] ?? fallback).toLocaleUpperCase();
}

export function profileColorValue(id: string): string {
  return PROFILE_COLORS.find((c) => c.id === id)?.value ?? PROFILE_COLORS[0].value;
}

/** Yüklenen görseli kare kırpıp 144 px JPEG data URL'ine dönüştürür. */
export function resizeProfileImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('read'));
      img.onload = () => {
        try {
          const size = 144;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('read'));
            return;
          }
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          const sx = (img.naturalWidth - side) / 2;
          const sy = (img.naturalHeight - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.84));
        } catch {
          reject(new Error('read'));
        }
      };
      img.src = String(reader.result ?? '');
    };
    reader.readAsDataURL(file);
  });
}
