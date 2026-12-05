import React, { Component, ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { BrandLogo } from './components/common/BrandLogo';

const RELOAD_RECOVERY_KEY = 'youpress_init_reload_ts';
const RELOAD_COOLDOWN_MS = 30_000;

function isRecoverableRuntimeError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === 'string'
      ? error
      : '';
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg) ||
    /Unable to preload CSS/i.test(msg) ||
    /Failed to execute 'appendChild' on 'Node'/i.test(msg) ||
    /Unexpected token '[:<]'/i.test(msg)
  );
}

function attemptSingleAutoReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastTs = Number(window.sessionStorage.getItem(RELOAD_RECOVERY_KEY) || '0');
    const now = Date.now();
    if (!Number.isFinite(lastTs) || now - lastTs > RELOAD_COOLDOWN_MS) {
      window.sessionStorage.setItem(RELOAD_RECOVERY_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // Ignore storage unavailability
  }
  return false;
}

async function performHardPlatformReload(): Promise<void> {
  try {
    window.sessionStorage.removeItem(RELOAD_RECOVERY_KEY);
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    // Best-effort cache cleanup
  }
  window.location.reload();
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    attemptSingleAutoReload();
  });
}

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class RootErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in NewsPress app:', error, errorInfo);
    if (isRecoverableRuntimeError(error)) {
      attemptSingleAutoReload();
    }
  }

  public render() {
    if (this.state.hasError) {
      const recoverable = isRecoverableRuntimeError(this.state.error);
      const displayMessage = recoverable
        ? 'A workspace module update is available. Reload the platform to load the latest version cleanly.'
        : 'A temporary display issue interrupted this view. Reload the platform to continue.';
      return (
        <div className="min-h-screen bg-[#f8fafd] dark:bg-[#202124] flex flex-col items-center justify-center p-6 text-center font-sans">
          <div className="max-w-md w-full bg-white dark:bg-[#292a2d] border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm text-left">
            <div className="flex items-center justify-between gap-2 mb-4">
              <BrandLogo size="sm" />
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Platform Notice
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              {displayMessage}
            </p>
            <button
              onClick={() => void performHardPlatformReload()}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs transition-colors cursor-pointer shadow-xs"
            >
              Reload Platform
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
