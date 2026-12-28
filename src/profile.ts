import '@fontsource/anton/latin-ext-400.css';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/space-grotesk/wght.css';
import '@fontsource/space-mono/latin-ext-400.css';
import '@fontsource/space-mono/latin-400.css';
import '@fontsource/space-mono/latin-ext-700.css';
import '@fontsource/space-mono/latin-700.css';
import type { CloudUser } from './cloud';
import { applyI18n, t } from './i18n';
import { renderSiteAccount } from './site-account';
import { initMobileEdge } from './mobile-edge';
import { initTheme } from './theme';
import {
  PROFILE_COLORS,
  cacheAccount,
  loadLocalProfile,
  profileColorValue,
  profileInitial,
  resizeProfileImage,
  saveLocalProfile,
  type LocalProfile,
} from './user-profile';
import './landing.css';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
};

const avatarEl = $<HTMLDivElement>('profileAvatar');
const previewName = $<HTMLElement>('profilePreviewName');
const previewSub = $<HTMLElement>('profilePreviewSub');
const form = $<HTMLFormElement>('profileForm');
const nameInput = $<HTMLInputElement>('profileName');
const colorsEl = $<HTMLDivElement>('profileColors');
const photoInput = $<HTMLInputElement>('profilePhotoInput');
const photoRemove = $<HTMLButtonElement>('profilePhotoRemove');
const statusEl = $<HTMLSpanElement>('profileStatus');
const accountEl = $<HTMLDivElement>('profileAccount');

applyI18n(document);
initTheme();
renderSiteAccount(document);
initMobileEdge();

const profile: LocalProfile = loadLocalProfile();
let draftName = profile.name;
let cloudUser: CloudUser | null = null;
let cloudMod: typeof import('./cloud') | null = null;
let cloudInitDone = false;
let statusTimer: number | undefined;

/* ---------- Mobil menü (genel sayfalarla aynı davranış) ---------- */

const toggle = document.getElementById('landingNavToggle') as HTMLButtonElement | null;
const mobileNav = document.getElementById('landingMobileNav') as HTMLElement | null;
const header = document.querySelector<HTMLElement>('.site-head');

function setNavOpen(open: boolean): void {
  if (!toggle || !mobileNav) return;
  mobileNav.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
}

if (toggle && mobileNav) {
  toggle.addEventListener('click', () => setNavOpen(mobileNav.hidden));
  mobileNav.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) setNavOpen(false);
  });
  document.addEventListener('pointerdown', (event) => {
    if (mobileNav.hidden || !(event.target instanceof Node)) return;
    if (!header?.contains(event.target)) setNavOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || mobileNav.hidden) return;
    setNavOpen(false);
    toggle?.focus();
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 900 && !mobileNav.hidden) setNavOpen(false);
  });
  setNavOpen(false);
}

/* ---------- Profil arayüzü ---------- */

function setStatus(text: string, isError = false): void {
  window.clearTimeout(statusTimer);
  statusEl.textContent = text;
  statusEl.classList.toggle('is-error', isError);
  if (text && !isError) {
    statusTimer = window.setTimeout(() => {
      statusEl.textContent = '';
    }, 2600);
  }
}

function renderColors(): void {
  colorsEl.innerHTML = PROFILE_COLORS.map((color) => {
    const active = profile.color === color.id;
    const label = t(`profile.color.${color.id}`);
    return `<button type="button" class="profile-color-btn${active ? ' is-active' : ''}" data-profile-color="${color.id}" style="--swatch: ${color.value}" aria-label="${label}" title="${label}" aria-pressed="${active}"></button>`;
  }).join('');
}

function renderPreview(): void {
  const displayName = draftName.trim() || cloudUser?.name || t('profile.defaultName');
  const photo = profile.photo || cloudUser?.photo || '';
  previewName.textContent = displayName;
  previewSub.textContent = cloudUser?.email ? t('profile.signedIn', { email: cloudUser.email }) : t('profile.signedOut');

  avatarEl.replaceChildren();
  if (photo) {
    const img = document.createElement('img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.src = photo;
    img.addEventListener('error', () => {
      img.remove();
      renderAvatarFallback(displayName);
    });
    avatarEl.style.background = '';
    avatarEl.append(img);
  } else {
    renderAvatarFallback(displayName);
  }
  photoRemove.hidden = !profile.photo;
}

function renderAvatarFallback(displayName: string): void {
  const fallback = document.createElement('span');
  fallback.textContent = profileInitial(displayName, 'W');
  avatarEl.style.background = profileColorValue(profile.color);
  avatarEl.replaceChildren(fallback);
}

function renderAccount(): void {
  if (cloudUser) {
    accountEl.innerHTML = `<div class="profile-account-text"><b>${escapeText(t('profile.signedIn', { email: cloudUser.email }))}</b></div>`;
    return;
  }
  const hint = `<div class="profile-account-text"><b>${escapeText(t('profile.signedOut'))}</b><span>${escapeText(t('profile.loginHint'))}</span></div>`;
  if (cloudMod) {
    accountEl.innerHTML = `${hint}<button class="btn btn-ink btn-sm" id="profileLoginBtn" type="button"><svg class="account-google" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg><span>${escapeText(t('profile.login'))}</span></button>`;
    document.getElementById('profileLoginBtn')?.addEventListener('click', () => {
      if (!cloudMod) return;
      void cloudMod.preloadGoogleIdentity();
      cloudMod.signInWithGoogle().catch((error: unknown) => {
        const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
        const text = code === 'auth/popup-blocked' ? t('auth.err.popupBlocked') : code === 'auth/popup-closed-by-user' ? t('auth.err.popupClosed') : code === 'auth/no-google-account' ? t('auth.err.noAccount') : code === 'auth/android-config-error' ? t('auth.err.androidConfig') : t('auth.err.generic');
        setStatus(text, true);
      });
    });
  } else if (cloudInitDone) {
    accountEl.innerHTML = `${hint}<a class="btn btn-ink btn-sm" href="./planla.html?login=1">${escapeText(t('auth.login'))}</a>`;
  } else {
    accountEl.innerHTML = hint;
  }
}

function escapeText(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

function persistProfile(): void {
  saveLocalProfile(profile);
  setStatus(t('profile.saved'));
  renderSiteAccount(document);
}

/* ---------- Olaylar ---------- */

form.addEventListener('submit', (event) => {
  event.preventDefault();
  profile.name = draftName.trim().slice(0, 40);
  draftName = profile.name;
  nameInput.value = profile.name;
  saveLocalProfile(profile);
  setStatus(t('profile.saved'));
  renderPreview();
  renderSiteAccount(document);
});

nameInput.addEventListener('input', () => {
  draftName = nameInput.value;
  renderPreview();
});

colorsEl.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const btn = event.target.closest<HTMLButtonElement>('[data-profile-color]');
  if (!btn?.dataset.profileColor) return;
  profile.color = btn.dataset.profileColor;
  renderColors();
  renderPreview();
  persistProfile();
});

photoInput.addEventListener('change', () => {
  const file = photoInput.files?.[0];
  photoInput.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    setStatus(t('profile.err.fileType'), true);
    return;
  }
  if (file.size > 5_000_000) {
    setStatus(t('profile.err.fileSize'), true);
    return;
  }
  void resizeProfileImage(file)
    .then((dataUrl) => {
      profile.photo = dataUrl;
      renderPreview();
      persistProfile();
    })
    .catch(() => setStatus(t('profile.err.fileRead'), true));
});

photoRemove.addEventListener('click', () => {
  profile.photo = '';
  renderPreview();
  persistProfile();
});

window.addEventListener('weekkit:langchange', () => {
  renderColors();
  renderPreview();
  renderAccount();
  renderSiteAccount(document);
  statusEl.textContent = '';
});

/* ---------- Başlat ---------- */

nameInput.value = profile.name;
renderColors();
renderPreview();
renderAccount();

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

// Hesap durumu (Google ile giriş) isteğe bağlı olarak yüklenir; çevrimdışıyken profil yerel çalışır.
void import('./cloud')
  .then(async (mod) => {
    cloudMod = mod;
    await mod.initAuth((user) => {
      cloudUser = user;
      cacheAccount(user);
      renderPreview();
      renderAccount();
      renderSiteAccount(document);
    });
    void mod.preloadGoogleIdentity().catch(() => undefined);
  })
  .catch(() => {
    cloudInitDone = true;
    renderAccount();
  })
  .finally(() => {
    cloudInitDone = true;
    window.setTimeout(renderAccount, 0);
  });
