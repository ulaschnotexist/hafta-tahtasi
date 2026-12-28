import '@fontsource/anton/latin-ext-400.css';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/space-grotesk/wght.css';
import '@fontsource/space-mono/latin-ext-400.css';
import '@fontsource/space-mono/latin-400.css';
import '@fontsource/space-mono/latin-ext-700.css';
import '@fontsource/space-mono/latin-700.css';
import { applyI18n } from './i18n';
import { renderSiteAccount } from './site-account';
import { initMobileEdge } from './mobile-edge';
import { initTheme } from './theme';
import './landing.css';

// Paylaşım bağlantıları ana sayfaya düşerse doğrudan shareKit sayfasına taşı.
const incomingShare = new URLSearchParams(window.location.search).get('share');
if (incomingShare) {
  const target = new URL('paylasim.html', window.location.href);
  target.search = '';
  target.hash = '';
  target.searchParams.set('share', incomingShare);
  window.location.replace(target.href);
}

applyI18n(document);
initTheme();
renderSiteAccount(document);
initMobileEdge();
window.addEventListener('weekkit:langchange', () => {
  renderSiteAccount(document);
});

const toggle = document.getElementById('landingNavToggle') as HTMLButtonElement | null;
const mobileNav = document.getElementById('landingMobileNav') as HTMLElement | null;
const header = document.querySelector<HTMLElement>('.site-head');

function setNavOpen(open: boolean): void {
  if (!toggle || !mobileNav) return;
  mobileNav.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
}

if (toggle && mobileNav) {
  toggle.addEventListener('click', () => {
    setNavOpen(mobileNav.hidden);
  });

  mobileNav.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) setNavOpen(false);
  });

  document.addEventListener('pointerdown', (event) => {
    if (mobileNav.hidden) return;
    if (!(event.target instanceof Node)) return;
    if (header?.contains(event.target)) return;
    setNavOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || mobileNav.hidden) return;
    setNavOpen(false);
    toggle.focus();
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 900 && !mobileNav.hidden) setNavOpen(false);
  });

  setNavOpen(false);
}

const yearEls = document.querySelectorAll<HTMLElement>('[data-year], #year');
const year = String(new Date().getFullYear());
yearEls.forEach((el) => {
  el.textContent = year;
});
