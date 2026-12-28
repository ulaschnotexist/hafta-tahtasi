import { t } from './i18n';
import { applyLocalProfile, profileInitial, readCachedAccount } from './user-profile';

/**
 * Hafif sayfaların (ana sayfa, rehber, profil) başlığındaki hesap alanını günceller.
 * Giriş yapılmışsa ad + avatar, yapılmamışsa "Giriş yap" bağlantısı görünür.
 */
export function renderSiteAccount(root: ParentNode = document): void {
  const cached = readCachedAccount();
  const user = cached ? applyLocalProfile(cached) : null;

  root.querySelectorAll<HTMLElement>('[data-site-account]').forEach((el) => {
    el.hidden = !user;
    if (!user) return;

    const displayName = user.name.trim() || t('profile.defaultName');
    const firstName = displayName.split(/\s+/)[0] || displayName;
    el.setAttribute('aria-label', t('auth.accountAria', { name: user.name, email: user.email }));
    el.setAttribute('title', t('menu.profile'));

    const nameEl = el.querySelector<HTMLElement>('[data-site-account-name]');
    if (nameEl) nameEl.textContent = firstName;

    const avatarEl = el.querySelector<HTMLElement>('[data-site-account-avatar]');
    if (!avatarEl) return;
    avatarEl.replaceChildren();

    const paintFallback = (): void => {
      avatarEl.replaceChildren();
      const fallback = document.createElement('span');
      fallback.textContent = profileInitial(displayName, 'W');
      avatarEl.append(fallback);
    };

    if (user.photo) {
      const img = document.createElement('img');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', paintFallback);
      img.src = user.photo;
      avatarEl.append(img);
    } else {
      paintFallback();
    }
  });

  root.querySelectorAll<HTMLElement>('[data-site-guest]').forEach((el) => {
    el.hidden = Boolean(user);
  });
}
