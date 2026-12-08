import { isDevMode } from '@angular/core';

export interface AppRuntimeConfig {
  apiBaseUrl: string;
  /** Cloudflare Turnstile site key (public); '' = captcha off (dev). */
  turnstileSiteKey: string;
  /** Injected by nginx; absent or empty DSN = Sentry disabled. */
  sentry?: { dsn: string; environment: string; release: string };
}

declare global {
  interface Window {
    /** Injected by the deploy (SSM) before bootstrap; absent in dev. */
    __WPIA__?: Partial<AppRuntimeConfig>;
    __FLASHCARDS_VERSION?: string;
  }
}

/** Local dev API, used only in dev mode when nothing is injected. */
const DEV_API_BASE_URL = 'http://127.0.0.1:8000';

/**
 * Runtime config: `window.__WPIA__` if injected, else the local dev API (dev mode
 * only). A production build without an injected URL throws at startup, and an
 * injected value must be an absolute http(s) URL: a relative one (`'/'`) would
 * make the interceptor's API-prefix match every relative URL.
 */
export function runtimeConfig(devMode: boolean = isDevMode()): AppRuntimeConfig {
  const injected = typeof window !== 'undefined' ? window.__WPIA__?.apiBaseUrl : undefined;
  if (injected === undefined && !devMode) {
    throw new Error('WPIA: window.__WPIA__.apiBaseUrl is not set (the deploy must inject the API base URL).');
  }
  const apiBaseUrl = (injected ?? DEV_API_BASE_URL).trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+/.test(apiBaseUrl)) {
    throw new Error(`WPIA: window.__WPIA__.apiBaseUrl must be an absolute http(s) URL, got ${JSON.stringify(injected)}.`);
  }
  const injectedCfg = typeof window !== 'undefined' ? window.__WPIA__ : undefined;
  const turnstileSiteKey = (injectedCfg?.turnstileSiteKey ?? '').trim();
  const sentry = injectedCfg?.sentry;
  return sentry ? { apiBaseUrl, turnstileSiteKey, sentry } : { apiBaseUrl, turnstileSiteKey };
}
