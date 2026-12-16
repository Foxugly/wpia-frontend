import { HttpErrorResponse } from '@angular/common/http';

/** API error codes with their own message (wpia-api services). */
export const API_ERROR_CODES = [
  'forbidden', 'invalid_password', 'superadmin_protected', 'ai_not_configured', 'ai_unavailable', 'ai_refused', 'ai_bad_output',
  'file_too_large', 'invalid_file', 'version_active', 'embeddings_missing', 'version_not_ready', 'account_exists',
  'too_many_asks', 'interpretations_lost', 'interpretation_without_article', 'interpretation_versions_mixed',
  'quota_exceeded', 'service_busy', 'plan_in_use', 'default_plan_required',
  'cannot_delete_self', 'invalid_filter', 'version_exists', 'invalid_dates', 'embedding_running',
  'embedding_interrupted', 'embedding_failed', 'interpretation_not_to_carry', 'carry_wrong_version',
  'draft_without_article', 'interpretation_not_draft', 'interpretation_not_validated', 'question_gone', 'not_reported',
] as const;

const KNOWN = new Set<string>(API_ERROR_CODES);

/** Transloco key of the message for an error code (a failed job's, for example). */
export function errorCodeKey(code: string): string {
  return KNOWN.has(code) ? `errors.${code}` : 'errors.generic';
}

/** Transloco key of the message for a failed API call (never the raw `detail`). */
export function apiErrorKey(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return 'errors.generic';
  // A known code wins, even on a 429 or a 5xx.
  const code = err.error?.code;
  if (typeof code === 'string' && KNOWN.has(code)) return `errors.${code}`;
  if (err.status === 429) return 'errors.throttled';
  if (err.status === 0 || err.status >= 500) return 'errors.network';
  return 'errors.generic';
}
