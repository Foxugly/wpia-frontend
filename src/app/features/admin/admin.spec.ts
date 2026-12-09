import { HttpTestingController } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { ConfirmationService } from '@openng/optimus-ui/api';

import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { AuthService } from '../../core/auth/auth.service';
import { adminGuard } from './admin.guard';
import { FeedbackComponent } from './feedback.component';
import { GlossaryComponent } from './glossary.component';
import { InterpretationsComponent } from './interpretations.component';
import { UsersComponent } from './users.component';
import { VersionsComponent } from './versions.component';

const ADMIN = `${API}/api/v1/admin/`;
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results });
const V = { id: 1, source: 3, source_name: 'WA', edition: '2030', language: 'en', file_name: 'a.md', state: 'ready', active: false, articles: 7, missing_embeddings: 2 };

async function setup(type: Type<unknown>) {
  localStorage.setItem('lang', 'fr');
  TestBed.configureTestingModule({ providers: featureTestProviders() });
  const fixture = TestBed.createComponent(type);
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const flush = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const answer = async (url: string, body: object) => {
    const req = http.expectOne((r) => r.url.endsWith(url));
    req.flush(body);
    await flush();
    return req.request;
  };
  const type_ = (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = (selector: string) => el.querySelector(selector)!.dispatchEvent(new Event('submit'));
  const click = (selector: string) => el.querySelector(selector)!.closest('button')!.click();
  await flush();
  return { el, http, flush, answer, type: type_, submit, click };
}

describe('adminGuard', () => {
  const run = (is_superuser: boolean) => {
    TestBed.configureTestingModule({ providers: featureTestProviders() });
    const auth = TestBed.inject(AuthService);
    (auth as unknown as { startSession(r: unknown): void }).startSession({ access: 'a', user: { id: 1, is_superuser } });
    return TestBed.runInInjectionContext(() => adminGuard({} as never, {} as never));
  };
  it('lets the superadmin in', () => expect(run(true)).toBe(true));
  it('sends the others home', () => {
    const result = run(false) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe('/');
  });
});

describe('administration', () => {
  it('invites a user', async () => {
    const t = await setup(UsersComponent);
    await t.answer('/admin/users/', page([]));
    t.type('input[name=email]', ' ann@x.be ');
    t.submit('.invite');
    const req = t.http.expectOne(`${ADMIN}users/`);
    expect([req.request.method, req.request.body]).toEqual(['POST', { email: 'ann@x.be', ui_language: 'fr' }]);
    req.flush({ code: 'account_exists' }, { status: 400, statusText: 'x' });
    await t.flush();
    expect(t.el.querySelector('[role=alert]')!.textContent).toContain('existe déjà');
  });

  it('blocks a user, never the superadmin', async () => {
    const t = await setup(UsersComponent);
    const ann = { id: 4, email: 'ann@x.be', invited: false, is_active: true, is_superuser: false };
    await t.answer('/admin/users/', page([{ ...ann, id: 1, is_superuser: true }, ann]));
    expect(t.el.querySelectorAll('.block').length).toBe(1);
    t.click('.block button');
    const req = await t.answer('/admin/users/4/', { ...ann, is_active: false });
    expect(req.body).toEqual({ is_active: false });
    expect(t.el.querySelector('.unblock')).not.toBeNull();
  });

  it('handles a reported answer', async () => {
    const t = await setup(FeedbackComponent);
    const row = { id: 2, email: 'u@x.be', question: 'q', answer: 'a', comment: '', handled: false, created_at: '2030-01-01T00:00:00Z' };
    await t.answer('/admin/feedback/', page([row]));
    t.click('.handle button');
    const req = await t.answer('/admin/feedback/2/', { ...row, handled: true });
    expect(req.body).toEqual({ handled: true });
    expect(t.el.querySelector('.card--done')).not.toBeNull();
  });

  it('adds a glossary term', async () => {
    const t = await setup(GlossaryComponent);
    await t.answer('/admin/glossary/', []);
    t.type('#g-fr', 'temps mort');
    t.type('#g-en', 'timeout, , time-out');
    t.submit('form');
    const req = t.http.expectOne(`${ADMIN}glossary/`);
    expect(req.request.body).toEqual({ term_fr: 'temps mort', synonyms_fr: [], terms_en: ['timeout', 'time-out'] });
  });

  it('attaches an interpretation to the article of that number', async () => {
    const t = await setup(InterpretationsComponent);
    await t.answer('/admin/interpretations/', page([]));
    await t.answer('/rules/', [{ id: 1, source: 'WA', edition: '2030', language: 'en' }]);
    await t.answer('/rules/1/', { articles: [{ id: 50, number: '2.1', title: 'T', text: '' }] });
    t.type('#i-title', 'Case 7');
    t.type('#i-text', 'Juggling');
    t.type('#i-number', '9.9');
    t.submit('form');
    t.http.expectNone(`${ADMIN}interpretations/`);
    t.type('#i-number', '2.1');
    t.submit('form');
    const req = t.http.expectOne(`${ADMIN}interpretations/`);
    expect(req.request.body).toEqual({ title: 'Case 7', text: 'Juggling', origin: '', article: 50 });
  });

  it('imports a file only after its preview', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/versions/', []);
    await t.answer('/admin/sources/', [{ id: 3, name: 'WA' }]);
    const input = t.el.querySelector<HTMLInputElement>('#v-file')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.md')] });
    input.dispatchEvent(new Event('change'));
    t.type('input[name=edition]', '2031');
    await t.flush();
    t.submit('.import');
    t.http.expectNone((r) => r.method === 'POST');
    t.click('.look button');
    await t.answer('/versions/preview/', { articles: [{ number: '1', title: 'FIELD', text: '' }], warnings: ['odd'], preamble: [], dropped: [] });
    expect(t.el.querySelector('.preview')!.textContent).toContain('odd');
    t.submit('.import');
    const body = t.http.expectOne((r) => r.url.endsWith('/admin/versions/')).request.body as FormData;
    expect([body.get('source'), body.get('language'), body.get('edition'), (body.get('file') as File).name]).toEqual(['3', 'fr', '2031', 'a.md']);
  });

  it('puts a version in force, indexes it, deletes it', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/sources/', []);
    await t.answer('/admin/versions/', [V]);
    t.click('.switch button');
    expect((await t.answer('/admin/versions/1/', V)).body).toEqual({ active: true });
    await t.answer('/admin/versions/', [V]);
    t.click('.embed button');
    await t.answer('/versions/1/embed/', V);
    await t.answer('/admin/versions/', [V]);
    const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
    t.click('.pi-trash');
    expect(confirm).toHaveBeenCalledOnce();
    t.http.expectNone(`${ADMIN}versions/1/`);
    confirm.mock.calls[0][0].accept!();
    expect(t.http.expectOne(`${ADMIN}versions/1/`).request.method).toBe('DELETE');
  });
});
