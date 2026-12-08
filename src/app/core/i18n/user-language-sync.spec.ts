import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AuthService } from '../auth/auth.service';
import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { LanguageService } from './language.service';
import { UserLanguageSync } from './user-language-sync';

function setup() {
  localStorage.setItem('lang', 'fr');
  TestBed.configureTestingModule({ providers: featureTestProviders() });
  const sync = TestBed.inject(UserLanguageSync);
  return { sync, lang: TestBed.inject(LanguageService), auth: TestBed.inject(AuthService), http: TestBed.inject(HttpTestingController) };
}

describe('UserLanguageSync', () => {
  it('applies the signed-in user language', () => {
    const { lang, auth } = setup();
    (auth as unknown as { startSession(r: unknown): void }).startSession({ access: 'a', user: { id: 1, ui_language: 'nl' } });
    TestBed.tick();
    expect(lang.activeLang()).toBe('nl');
  });

  it('saves a language change on the profile when signed in', () => {
    const { sync, auth, http } = setup();
    (auth as unknown as { startSession(r: unknown): void }).startSession({ access: 'a', user: { id: 1, ui_language: 'fr' } });
    TestBed.tick();
    sync.choose('en');
    const req = http.expectOne(`${API}/api/v1/auth/me/`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ ui_language: 'en' });
  });

  it('only switches locally for a guest', () => {
    const { sync, lang, http } = setup();
    sync.choose('en');
    http.expectNone(`${API}/api/v1/auth/me/`);
    expect(lang.activeLang()).toBe('en');
  });
});
