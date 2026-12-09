import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';

/** Hides the administration from the others; the API is what enforces it. */
export const adminGuard: CanActivateFn = () =>
  inject(AuthService).user()?.is_superuser === true || inject(Router).createUrlTree(['/']);
