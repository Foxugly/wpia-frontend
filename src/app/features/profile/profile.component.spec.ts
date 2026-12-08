import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AuthService } from '../../core/auth/auth.service';
import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { ProfileComponent } from './profile.component';

describe('ProfileComponent', () => {
  it('saves the names (the language is the switcher in the top bar)', async () => {
    localStorage.setItem('lang', 'fr');
    TestBed.configureTestingModule({ providers: featureTestProviders() });
    const auth = TestBed.inject(AuthService);
    (auth as unknown as { startSession(r: unknown): void }).startSession({
      access: 'a',
      user: { id: 1, email: 'ann@x.be', first_name: 'Ann', last_name: '', ui_language: 'fr' },
    });
    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect((el.querySelector('#profile-first-name') as HTMLInputElement).value).toBe('Ann');
    const last = el.querySelector('#profile-last-name') as HTMLInputElement;
    last.value = 'Peeters';
    last.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    const http = TestBed.inject(HttpTestingController);
    const req = http.expectOne(`${API}/api/v1/auth/me/`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ first_name: 'Ann', last_name: 'Peeters' });
    expect(el.querySelector('a[href="/forgot-password"]')).not.toBeNull();
  });
});
