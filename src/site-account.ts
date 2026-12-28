import { t } from './i18n';
import { applyLocalProfile, cacheAccount, profileInitial, readCachedAccount } from './user-profile';
import type { CloudUser } from './cloud';

const ICON_USER =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.5 20c.7-4 3.5-6 7.5-6s6.8 2 7.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_SYNC =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.2 8.4A8 8 0 0 0 5.3 7M4.8 15.6A8 8 0 0 0 18.7 17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M19.5 4.2v4.4h-4.4M4.5 19.8v-4.4h4.4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_LOGOUT =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4.5H6.2A1.7 1.7 0 0 0 4.5 6.2v11.6a1.7 1.7 0 0 0 1.7 1.7H10M15.5 8l4 4-4 4M19 12H9.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let siteAccountBound = false;
let sitePopover: HTMLDivElement | null = null;
let siteLastTrigger: HTMLElement | null = null;
let siteSigningOut = false;

function escapeHtml(value: string): string {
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

function cachedSiteUser(): CloudUser | null {
  const cached = readCachedAccount();
  return cached ? applyLocalProfile(cached) : null;
}

function paintSiteAvatar(container: HTMLElement, user: CloudUser, displayName: string): void {
  container.replaceChildren();
  const paintFallback = (): void => {
    container.replaceChildren();
    const fallback = document.createElement('span');
    fallback.textContent = profileInitial(displayName, 'W');
    container.append(fallback);
  };
  if (user.photo) {
    const img = document.createElement('img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', paintFallback);
    img.src = user.photo;
    container.append(img);
  } else {
    paintFallback();
  }
}

function ensureSitePopover(): HTMLDivElement | null {
  if (sitePopover?.isConnected) return sitePopover;
  const host = document.querySelector<HTMLElement>('.site-head-actions');
  if (!host) return null;
  const pop = document.createElement('div');
  pop.className = 'menu-pop account-pop site-account-pop';
  pop.id = 'siteAccountPop';
  pop.hidden = true;
  host.append(pop);
  sitePopover = pop;
  return pop;
}

function siteTriggers(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-site-account]')];
}

function syncSiteTriggerState(expanded: boolean): void {
  siteTriggers().forEach((el) => el.setAttribute('aria-expanded', String(expanded)));
}

function renderSitePopoverContent(user: CloudUser): void {
  const pop = ensureSitePopover();
  if (!pop) return;
  const displayName = user.name.trim() || t('profile.defaultName');
  const fallback = profileInitial(displayName, 'W');
  const photoHtml = user.photo
    ? `<img src="${escapeHtml(user.photo)}" alt="" referrerpolicy="no-referrer" />`
    : `<span class="avatar-fallback">${escapeHtml(fallback)}</span>`;
  pop.innerHTML = `<div class="account-user">
    <div class="account-id">
      <span class="account-avatar" aria-hidden="true">${photoHtml}</span>
      <span class="account-id-text"><b>${escapeHtml(displayName)}</b><small>${escapeHtml(user.email || '—')}</small></span>
    </div>
    <p class="account-cloud is-synced"><i aria-hidden="true"></i><span>${escapeHtml(t('cloud.synced'))}</span></p>
    <div class="account-actions">
      <a class="menu-item account-action" href="./profil.html">
        <span class="menu-item-icon" aria-hidden="true">${ICON_USER}</span>
        <span><b>${escapeHtml(t('menu.profile'))}</b><small>${escapeHtml(t('menu.profile.sub'))}</small></span>
      </a>
      <button class="menu-item account-action" type="button" data-site-sync>
        <span class="menu-item-icon" aria-hidden="true">${ICON_SYNC}</span>
        <span><b>${escapeHtml(t('auth.syncNow'))}</b><small>${escapeHtml(t('auth.syncNow.sub'))}</small></span>
      </button>
      <button class="menu-item menu-item-danger account-action account-action-danger" type="button" data-site-signout>
        <span class="menu-item-icon" aria-hidden="true">${ICON_LOGOUT}</span>
        <span><b>${escapeHtml(t('auth.signOut'))}</b><small>${escapeHtml(t('auth.signOut.sub'))}</small></span>
      </button>
    </div>
  </div>`;
  if (user.photo) {
    const img = pop.querySelector<HTMLImageElement>('.account-avatar img');
    img?.addEventListener('error', () => {
      const wrap = pop.querySelector<HTMLElement>('.account-avatar');
      if (!wrap) return;
      wrap.replaceChildren();
      const span = document.createElement('span');
      span.className = 'avatar-fallback';
      span.textContent = fallback;
      wrap.append(span);
    });
  }
}

function openSiteAccountPopover(trigger: HTMLElement): void {
  const user = cachedSiteUser();
  if (!user) return;
  const pop = ensureSitePopover();
  if (!pop) return;
  renderSitePopoverContent(user);
  // Mobil menü açıksa hesap penceresi açılırken kapat.
  const mobileNav = document.getElementById('landingMobileNav');
  if (mobileNav && !mobileNav.hidden) {
    mobileNav.hidden = true;
    document.getElementById('landingNavToggle')?.setAttribute('aria-expanded', 'false');
  }
  pop.hidden = false;
  siteLastTrigger = trigger;
  syncSiteTriggerState(true);
}

function closeSiteAccountPopover(returnFocus = false): void {
  const pop = sitePopover ?? ensureSitePopover();
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  syncSiteTriggerState(false);
  if (returnFocus) siteLastTrigger?.focus();
}

async function siteSignOut(): Promise<void> {
  if (siteSigningOut) return;
  siteSigningOut = true;
  const pop = sitePopover;
  pop?.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.disabled = true;
  });
  try {
    const mod = await import('./cloud');
    await mod.signOutCloud();
  } catch {
    /* çevrimdışıysa yerel oturum yine de kapatılır */
  }
  cacheAccount(null);
  try {
    localStorage.removeItem('hafta-tahtasi:v1');
  } catch {
    /* yoksay */
  }
  siteSigningOut = false;
  closeSiteAccountPopover();
  renderSiteAccount(document);
}

function bindSiteAccount(): void {
  if (siteAccountBound) return;
  siteAccountBound = true;
  const pop = ensureSitePopover();
  if (!pop) return;

  document.querySelectorAll<HTMLElement>('[data-site-account]').forEach((trigger) => {
    trigger.addEventListener('click', (event) => {
      event.preventDefault();
      if (!cachedSiteUser()) return;
      if (pop.hidden) openSiteAccountPopover(trigger);
      else closeSiteAccountPopover();
    });
  });

  pop.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('[data-site-sync]')) {
      event.preventDefault();
      closeSiteAccountPopover();
      window.location.href = './planla.html?sync=1';
      return;
    }
    if (event.target.closest('[data-site-signout]')) {
      event.preventDefault();
      void siteSignOut();
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (pop.hidden || !(event.target instanceof Node)) return;
    if (pop.contains(event.target)) return;
    if (event.target instanceof Element && event.target.closest('[data-site-account]')) return;
    closeSiteAccountPopover();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || pop.hidden) return;
    closeSiteAccountPopover(true);
  });

  window.addEventListener('storage', (event) => {
    if (event.key && (event.key.startsWith('weekkit:') || event.key.startsWith('hafta-tahtasi'))) {
      renderSiteAccount(document);
    }
  });
}

/**
 * Hafif sayfaların (ana sayfa, rehber, profil) başlığındaki hesap alanını günceller.
 * Giriş yapılmışsa ad + avatar düğmesi ve menü içindeki hesap seçenekleri görünür.
 */
export function renderSiteAccount(root: ParentNode = document): void {
  bindSiteAccount();
  const user = cachedSiteUser();
  const displayName = user ? user.name.trim() || t('profile.defaultName') : '';

  root.querySelectorAll<HTMLElement>('[data-site-account]').forEach((el) => {
    el.hidden = !user;
    if (!user) return;

    const firstName = displayName.split(/\s+/)[0] || displayName;
    el.setAttribute('aria-label', t('auth.accountAria', { name: user.name, email: user.email }));
    el.setAttribute('title', t('menu.profile'));

    const nameEl = el.querySelector<HTMLElement>('[data-site-account-name]');
    if (nameEl) nameEl.textContent = firstName;

    const avatarEl = el.querySelector<HTMLElement>('[data-site-account-avatar]');
    if (avatarEl) paintSiteAvatar(avatarEl, user, displayName);
  });

  root.querySelectorAll<HTMLElement>('[data-site-guest]').forEach((el) => {
    el.hidden = Boolean(user);
  });

  const pop = ensureSitePopover();
  if (!pop) return;
  if (user) {
    if (!pop.hidden) renderSitePopoverContent(user);
    else pop.innerHTML = '';
  } else {
    pop.hidden = true;
    pop.innerHTML = '';
    syncSiteTriggerState(false);
  }
}
