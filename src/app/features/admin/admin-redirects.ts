import { inject } from '@angular/core';
import { CanActivateFn, Route, Router } from '@angular/router';

/**
 * `/admin/feedback` (« Signalements », gone) → `/admin/questions?reason=feedback`: the reported
 * answers are a filter of « Questions », which lists them with the same actions. Old links and
 * bookmarks land there. A guard, not `redirectTo`: a relative redirect drops its query string.
 * Apart from the shell so the routes do not load it eagerly.
 */
export const toReportedQuestions: CanActivateFn = (_route, state) => {
  const path = state.url.split(/[?#]/)[0].replace(/\/feedback$/, '/questions');
  return inject(Router).createUrlTree([path], { queryParams: { reason: 'feedback' } });
};

export const FEEDBACK_REDIRECT: Route = { path: 'feedback', canActivate: [toReportedQuestions], children: [] };
