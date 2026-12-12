import React, { useEffect, useState } from 'react';

/**
 * iOS does not support the browser install prompt, so we show the
 * "Add to Home Screen" instructions instead. Android/Chrome gets the native
 * prompt when available. Dismissal is remembered per browser.
 */
const STORAGE_KEY = 'qm-install-dismissed-v1';

const isIos = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iDevice = /iphone|ipad|ipod/i.test(ua);
  const iPadOs = navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1;
  return iDevice || iPadOs;
};

const isStandalone = (): boolean => {
  if (typeof window === 'undefined') return false;
  return (
    (window.navigator as any).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
};

const InstallPrompt: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [ios, setIos] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  // Never cover the sign-in / sign-up flow: those screens have their primary
  // buttons at the bottom of the viewport and an overlay there blocks them.
  const isAuthRoute = (): boolean => /^#\/(login|register|reset-password)/.test(window.location.hash || '');

  useEffect(() => {
    if (isStandalone()) return;
    if (localStorage.getItem(STORAGE_KEY) === '1') return;
    if (isAuthRoute()) return;

    const iosDevice = isIos();
    setIos(iosDevice);

    let timer: ReturnType<typeof setTimeout> | undefined;

    const onHashChange = () => {
      if (isAuthRoute()) setVisible(false);
    };
    window.addEventListener('hashchange', onHashChange);

    if (iosDevice) {
      // Give the page a moment to settle so the prompt does not hide content
      // the user is reading or the buttons at the top of the fold.
      timer = setTimeout(() => {
        if (!isAuthRoute()) setVisible(true);
      }, 3000);
      return () => {
        if (timer) clearTimeout(timer);
        window.removeEventListener('hashchange', onHashChange);
      };
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event);
      if (!isAuthRoute()) setVisible(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    // If the browser never fires the event (Safari desktop, Firefox), stay quiet.
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, '1');
    setVisible(false);
  };

  const installAndroid = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch {
      /* ignored */
    }
    setDeferredPrompt(null);
    dismiss();
  };

  if (!visible) return null;

  return (
    <div className="fixed left-0 right-0 bottom-0 z-[120] p-3 sm:p-4" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
      <div className="max-w-md mx-auto rounded-2xl border border-primary/30 bg-dark-800/95 backdrop-blur shadow-2xl p-4">
        <div className="flex items-start gap-3">
          <img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-white">Install Queue Marshal</p>
            {ios ? (
              <p className="mt-1 text-xs text-dark-200 leading-relaxed">
                Tap the <span className="font-semibold text-white">Share</span> button
                <span className="mx-1">⬆️</span> at the bottom of Safari, then choose
                <span className="font-semibold text-white"> “Add to Home Screen”</span>. It opens full-screen like an app.
              </p>
            ) : (
              <p className="mt-1 text-xs text-dark-200 leading-relaxed">
                Add Queue Marshal to your home screen for full-screen access and faster payments.
              </p>
            )}
          </div>
          <button onClick={dismiss} aria-label="Dismiss" className="text-dark-400 hover:text-white leading-none text-lg">✕</button>
        </div>

        <div className="mt-3 flex gap-2 justify-end">
          {ios ? (
            <button onClick={dismiss} className="px-3.5 py-2 rounded-xl bg-primary text-dark-900 text-xs font-bold">
              Got it
            </button>
          ) : (
            <>
              <button onClick={dismiss} className="px-3.5 py-2 rounded-xl border border-dark-600 text-dark-200 text-xs">
                Not now
              </button>
              <button onClick={installAndroid} className="px-3.5 py-2 rounded-xl bg-primary text-dark-900 text-xs font-bold">
                Install app
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default InstallPrompt;
