import { HttpErrorResponse } from '@angular/common/http';

/** Transloco key for a failed account call (invitation / reset). */
export function accountErrorKey(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return 'errors.generic';
  if (err.status === 429) return 'errors.throttled';
  if (err.status === 0 || err.status >= 500) return 'errors.network';
  const code = err.error?.code;
  if (code === 'invalid_key') return 'account.invalid_link';
  if (code === 'captcha_failed') return 'account.captcha_failed';
  if (code === 'invalid_password' || err.error?.password || err.error?.new_password) {
    return 'account.password_invalid';
  }
  return 'errors.generic';
}

/** Password + confirmation must match (form-level validator). */
export function samePasswords(control: { get(name: string): { value: unknown } | null }) {
  const a = control.get('password')?.value;
  const b = control.get('password2')?.value;
  return a && b && a !== b ? { mismatch: true } : null;
}
