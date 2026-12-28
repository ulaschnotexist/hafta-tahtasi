import { t } from './i18n';
import { getAndroidBridge } from './android-bridge';

export type Theme = 'light' | 'dark';
const STORAGE_KEY = 'weekkit:theme';

function systemTheme(): Theme {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readSavedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function updateThemeToggles(): void {
  const dark = getTheme() === 'dark';
  const label = dark ? t('theme.toLight') : t('theme.toDark');
  document.querySelectorAll<HTMLElement>('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.setAttribute('aria-pressed', String(dark));
    btn.dataset.themeState = dark ? 'dark' : 'light';
  });
}

function applyTheme(theme: Theme, persist: boolean): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* yoksay */
    }
  }
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#12110e' : '#F3EEE3';
  try {
    getAndroidBridge()?.setTheme?.(theme === 'dark');
  } catch {
    /* yoksay */
  }
  updateThemeToggles();
}

let themeBound = false;

export function initTheme(): void {
  const saved = readSavedTheme();
  const initial: Theme = saved ?? (document.documentElement.dataset.theme === 'dark' || document.documentElement.dataset.theme === 'light'
    ? getTheme()
    : systemTheme());
  applyTheme(initial, false);
  if (themeBound) return;
  themeBound = true;
  document.addEventListener('click', (event) => {
    const toggle = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-theme-toggle]') : null;
    if (!toggle) return;
    event.preventDefault();
    applyTheme(getTheme() === 'dark' ? 'light' : 'dark', true);
  });
  window.addEventListener('weekkit:langchange', updateThemeToggles);
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      const next = readSavedTheme() ?? systemTheme();
      applyTheme(next, false);
    }
  });
  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
      if (!readSavedTheme()) applyTheme(systemTheme(), false);
    });
  }
}

export function toggleTheme(): void {
  applyTheme(getTheme() === 'dark' ? 'light' : 'dark', true);
}
