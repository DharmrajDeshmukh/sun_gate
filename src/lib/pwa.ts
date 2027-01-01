import { registerSW } from 'virtual:pwa-register';

let updateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const listeners = new Set<(available: boolean) => void>();
let updateAvailable = false;

export function subscribeSwUpdate(fn: (available: boolean) => void): () => void {
  listeners.add(fn);
  fn(updateAvailable);
  return () => listeners.delete(fn);
}

export function applySwUpdate(): void {
  // Never force reload during an active exam!
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/exam/')) {
    return;
  }
  if (updateFn) {
    updateFn(true);
  }
}

export function initPwaRegistration(): void {
  if (typeof window === 'undefined') return;
  try {
    updateFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateAvailable = true;
        listeners.forEach((fn) => fn(true));
      },
      onOfflineReady() {
        // App shell + KaTeX fonts are fully cached for offline launch
      },
      onRegisterError() {
        // Ignore gracefully in dev or unsupported browsers
      },
    });
  } catch {
    // Graceful fallback
  }
}
