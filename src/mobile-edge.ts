/**
 * iOS 26 Safari, alt tarayıcı çubuğunun rengini sayfanın alt kenarına dokunan
 * sabit bir öğenin background-color değerinden alır (theme-color artık kullanılmıyor).
 * Altbilgi görünürken koyu, diğer durumlarda sayfa rengiyle uyumlu ince bir kenar şeridi
 * yalnızca iOS'ta gösterilir; böylece alttaki açık renk kesikliği oluşmaz.
 */
let mobileEdgeBound = false;

function detectIOS(): boolean {
  const ua = navigator.userAgent;
  if (/iP(hone|ad|od)/.test(ua)) return true;
  const touch = navigator.maxTouchPoints ?? 0;
  return touch > 1 && (navigator.platform === 'MacIntel' || /Macintosh/.test(ua));
}

function updateMobileEdge(strip: HTMLElement): void {
  const footer = document.querySelector<HTMLElement>('.site-footer, .site-foot');
  const vh = window.visualViewport?.height ?? window.innerHeight;
  let dark = false;
  if (footer) {
    const rect = footer.getBoundingClientRect();
    dark = rect.top <= vh - 48;
  }
  strip.classList.toggle('is-dark', dark);
}

export function initMobileEdge(): void {
  const root = document.documentElement;
  root.classList.toggle('is-ios', detectIOS());
  let strip = document.querySelector<HTMLElement>('.edge-bottom');
  if (!strip) {
    strip = document.createElement('div');
    strip.className = 'edge-bottom';
    strip.setAttribute('aria-hidden', 'true');
    document.body.append(strip);
  }
  const el = strip;
  updateMobileEdge(el);
  if (mobileEdgeBound) return;
  mobileEdgeBound = true;
  const sync = (): void => updateMobileEdge(el);
  window.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync);
  window.addEventListener('orientationchange', () => window.setTimeout(sync, 180));
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', sync);
    window.visualViewport.addEventListener('scroll', sync);
  }
  document.addEventListener('visibilitychange', sync);
  window.setTimeout(sync, 250);
  window.setTimeout(sync, 1200);
}
