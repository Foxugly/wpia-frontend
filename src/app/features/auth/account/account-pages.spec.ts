import { HttpTestingController } from '@angular/common/http/testing';
import { Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';

import { LanguageService } from '../../../core/i18n/language.service';
import { API, featureTestProviders } from '../../../../testing/feature-test.testing';
import { ForgotPasswordComponent } from './forgot-password.component';
import { RegisterComponent } from './register.component';
import { SetPasswordComponent } from './set-password.component';

@Component({ template: '' })
class Stub {}

beforeEach(() => localStorage.setItem('lang', 'fr'));

async function setup<T>(component: Type<T>, url: string) {
  TestBed.configureTestingModule({
    providers: featureTestProviders([
      { path: 'forgot-password', component: ForgotPasswordComponent },
      { path: 'register', component: RegisterComponent },
      { path: ':lang/invite/:key', component: SetPasswordComponent, data: { invite: true } },
      { path: ':lang/signup/:key', component: SetPasswordComponent, data: { invite: true, signup: true } },
      { path: ':lang/reset/:key', component: SetPasswordComponent },
      { path: 'login', component: Stub },
    ]),
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, component);
  const fixture = harness.fixture as ComponentFixture<unknown>;
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, http: TestBed.inject(HttpTestingController) };
}

function type(fixture: ComponentFixture<unknown>, selector: string, value: string) {
  const input = fixture.nativeElement.querySelector(selector) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function submit(fixture: ComponentFixture<unknown>) {
  fixture.detectChanges();
  (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
}

async function settle(fixture: ComponentFixture<unknown>) {
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('ForgotPasswordComponent', () => {
  it('posts the email and shows the neutral confirmation', async () => {
    const { fixture, http } = await setup(ForgotPasswordComponent, '/forgot-password');
    type(fixture, '#forgot-email', 'ann@x.be');
    submit(fixture);
    http.expectOne(`${API}/api/v1/auth/password/reset/`).flush({ detail: 'ok' });
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Si un compte existe');
  });
});

describe('Invitation link', () => {
  async function accept(url: string) {
    const ctx = await setup(SetPasswordComponent, url);
    type(ctx.fixture, '#reset-password', 'a-long-enough-password');
    type(ctx.fixture, '#reset-password2', 'a-long-enough-password');
    submit(ctx.fixture);
    return { ...ctx, req: ctx.http.expectOne(`${API}/api/v1/auth/invite/accept/`) };
  }

  it('takes the language from the link and sets the password', async () => {
    const { fixture, req } = await accept('/nl/invite/MQ-abc');
    expect(TestBed.inject(LanguageService).activeLang()).toBe('nl');
    expect(req.request.body).toEqual({ key: 'MQ-abc', new_password: 'a-long-enough-password' });
    req.flush({ detail: 'ok' });
    await settle(fixture);
    expect(fixture.nativeElement.querySelector('a[href="/login"]')).not.toBeNull();
  });

  it('an expired invitation says whom to ask', async () => {
    const { fixture, req } = await accept('/fr/invite/bad');
    req.flush({ code: 'invalid_key', detail: 'x' }, { status: 400, statusText: 'Bad Request' });
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Demandez une nouvelle invitation');
  });

  it('refuses two different passwords without calling the API', async () => {
    const { fixture, http } = await setup(SetPasswordComponent, '/fr/invite/k');
    type(fixture, '#reset-password', 'a-long-enough-password');
    type(fixture, '#reset-password2', 'another-password-1');
    submit(fixture);
    http.expectNone(`${API}/api/v1/auth/invite/accept/`);
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Les mots de passe ne correspondent pas');
  });
});

describe('SetPasswordComponent', () => {
  it('posts the key and the new password', async () => {
    const { fixture, http } = await setup(SetPasswordComponent, '/en/reset/MQ-k');
    type(fixture, '#reset-password', 'a-long-enough-password');
    type(fixture, '#reset-password2', 'a-long-enough-password');
    submit(fixture);
    const req = http.expectOne(`${API}/api/v1/auth/password/reset/confirm/`);
    expect(req.request.body).toEqual({ key: 'MQ-k', new_password: 'a-long-enough-password' });
    req.flush({ detail: 'ok' });
    await settle(fixture);
    expect(fixture.nativeElement.querySelector('a[href="/login"]')).not.toBeNull();
  });
});

describe('RegisterComponent', () => {
  it('posts the address in the page language and shows the neutral confirmation', async () => {
    const { fixture, http } = await setup(RegisterComponent, '/register');
    type(fixture, '#register-email', 'ann@x.be');
    submit(fixture);
    const req = http.expectOne(`${API}/api/v1/auth/register/`);
    expect(req.request.body).toEqual({ email: 'ann@x.be', ui_language: 'fr' });
    req.flush({ detail: 'ok' });
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Ouvrez le lien reçu');
  });

  it('refuses an invalid address without calling the API', async () => {
    const { fixture, http } = await setup(RegisterComponent, '/register');
    type(fixture, '#register-email', 'not-an-address');
    submit(fixture);
    http.expectNone(`${API}/api/v1/auth/register/`);
  });
});

describe('Registration link', () => {
  async function confirm(url: string) {
    const ctx = await setup(SetPasswordComponent, url);
    type(ctx.fixture, '#reset-password', 'a-long-enough-password');
    type(ctx.fixture, '#reset-password2', 'a-long-enough-password');
    submit(ctx.fixture);
    return { ...ctx, req: ctx.http.expectOne(`${API}/api/v1/auth/invite/accept/`) };
  }

  it('uses the invitation key and says the account is active', async () => {
    const { fixture, req } = await confirm('/fr/signup/MQ-abc');
    expect(fixture.nativeElement.textContent).toContain('Confirmer mon inscription');
    req.flush({ detail: 'ok' });
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Votre adresse est confirmée');
  });

  it('an expired link says to register again', async () => {
    const { fixture, req } = await confirm('/fr/signup/bad');
    req.flush({ code: 'invalid_key', detail: 'x' }, { status: 400, statusText: 'Bad Request' });
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Inscrivez-vous à nouveau');
  });
});
