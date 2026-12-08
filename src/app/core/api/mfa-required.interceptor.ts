import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { AuthService } from '../auth/auth.service';

/**
 * A member whose session skipped the second factor (e.g. a player who was just
 * made moderator) gets 403 `mfa_required` on collection routes: sign out and
 * ask for a fresh login (which now goes through TOTP). No retry, so no loop.
 */
export const mfaRequiredInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return next(req).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 403 && err.error?.code === 'mfa_required') {
        auth.logout().subscribe();
        void router.navigate(['/login'], { queryParams: { reason: 'mfa' } });
      }
      return throwError(() => err);
    }),
  );
};
