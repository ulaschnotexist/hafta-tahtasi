/** Android WebView uygulamasındaki yerel köprü (MainActivity.AndroidBridge). */
export interface WeekKitAndroidBridge {
  getPlatform(): string;
  getAppVersion(): string;
  copyToClipboard(text: string): boolean;
  saveFile(base64: string, mime: string, filename: string): void;
  signInWithGoogle(): void;
  setTheme?(dark: boolean): void;
}

declare global {
  interface Window {
    AndroidBridge?: WeekKitAndroidBridge;
    __weekkitAndroidAuth?: (idToken: string | null, error: string | null) => void;
  }
}

export function getAndroidBridge(): WeekKitAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.AndroidBridge;
  return bridge && typeof bridge.getPlatform === 'function' ? bridge : null;
}
