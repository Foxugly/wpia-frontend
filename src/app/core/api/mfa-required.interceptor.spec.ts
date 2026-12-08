import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { AuthService } from '../auth/auth.service';
import { mfaRequiredInterceptor } from './mfa-required.interceptor';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(withInterceptors([mfaRequiredInterceptor])), provideHttpClientTesting()],
  });
  const auth = TestBed.inject(AuthService);
  const logout = vi.spyOn(auth, 'logout').mockReturnValue({ subscribe: () => undefined } as never);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  return { http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController), logout, navigate };
}

describe('mfaRequiredInterceptor', () => {
  it('signs out and sends to /login?reason=mfa on 403 mfa_required', () => {
    const { http, ctrl, logout, navigate } = setup();
    http.get('/api/v1/collections/').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/v1/collections/').flush({ code: 'mfa_required', detail: 'x' }, { status: 403, statusText: 'Forbidden' });
    expect(logout).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'mfa' } });
  });

  it('leaves other 403s alone', () => {
    const { http, ctrl, logout } = setup();
    http.get('/api/v1/x/').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/v1/x/').flush({ code: 'forbidden', detail: 'x' }, { status: 403, statusText: 'Forbidden' });
    expect(logout).not.toHaveBeenCalled();
  });
});
