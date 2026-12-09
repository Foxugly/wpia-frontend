import { HttpErrorResponse } from '@angular/common/http';

/** API error codes with their own message (wpia-api services). */
export const API_ERROR_CODES = [
  'forbidden', 'invalid_password', 'superadmin_protected', 'ai_not_configured', 'ai_unavailable', 'ai_refused', 'ai_bad_output',
  'file_too_large', 'invalid_file', 'version_active', 'embeddings_missing', 'version_not_ready', 'account_exists',
] as const;

const KNOWN = new Set<string>(API_ERROR_CODES);

/** Transloco key of the message for a failed API call (never the raw `detail`). */
export function apiErrorKey(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return 'errors.generic';
  if (err.status === 429) return 'errors.throttled';
  // A known code wins, even on a 5xx (the AI errors are 502/503 with a code).
  const code = err.error?.code;
  if (typeof code === 'string' && KNOWN.has(code)) return `errors.${code}`;
  if (err.status === 0 || err.status >= 500) return 'errors.network';
  return 'errors.generic';
}
