import { HttpTestingController } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { ConfirmationService } from '@openng/optimus-ui/api';

import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { AuthService } from '../../core/auth/auth.service';
import { adminGuard } from './admin.guard';
import { CostsComponent, usd } from './costs.component';
import { FeedbackComponent } from './feedback.component';
import { GlossaryComponent } from './glossary.component';
import { InterpretationsComponent } from './interpretations.component';
import { PlansComponent, dailyLimit } from './plans.component';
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

  it('sets the plan of an account', async () => {
    const t = await setup(UsersComponent);
    const ann = { id: 4, email: 'ann@x.be', invited: false, is_active: true, is_superuser: false, plan: null, plan_until: null, plan_in_force: 'Gratuit', questions_today: 3 };
    await t.answer('/admin/plans/', [{ id: 3, name: 'Pro', daily_questions: 50, is_default: false, users: 0 }]);
    await t.answer('/admin/users/', page([ann]));
    expect(t.el.querySelector('tbody')!.textContent).toContain('Gratuit');
    const select = t.el.querySelector<HTMLSelectElement>('select.plan')!;
    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    const req = await t.answer('/admin/users/4/', { ...ann, plan: 3, plan_in_force: 'Pro' });
    expect(req.body).toEqual({ plan: 3 });
    const until = t.el.querySelector<HTMLInputElement>('input.until')!;
    until.value = '2031-01-31';
    until.dispatchEvent(new Event('change'));
    const req2 = await t.answer('/admin/users/4/', { ...ann, plan: 3, plan_until: '2031-01-31' });
    expect(req2.body).toEqual({ plan_until: '2031-01-31' });
  });

  it('edits the plans', async () => {
    const t = await setup(PlansComponent);
    const free = { id: 1, name: 'Gratuit', daily_questions: 5, is_default: true, position: 0, users: 2 };
    const pro = { id: 3, name: 'Pro', daily_questions: 50, is_default: false, position: 2, users: 0 };
    await t.answer('/admin/plans/', [free, { ...pro, id: 4, name: 'Ultimate', daily_questions: null }]);
    expect(t.el.textContent).toContain('Illimité');
    expect(t.el.querySelectorAll('.make-default').length).toBe(1);
    t.type('#p-name', ' Club ');
    t.type('#p-daily', '20');
    t.submit('form');
    const req = t.http.expectOne(`${ADMIN}plans/`);
    expect([req.request.method, req.request.body]).toEqual(['POST', { name: 'Club', daily_questions: 20 }]);
    req.flush({ ...pro, id: 5, name: 'Club', daily_questions: 20 });
    await t.answer('/admin/plans/', [free, { ...pro, id: 4, name: 'Ultimate', daily_questions: null }]);
    t.click('.make-default button');
    const made = t.http.expectOne((r) => r.url.endsWith('/admin/plans/4/'));
    expect([made.request.method, made.request.body]).toEqual(['PATCH', { is_default: true }]);
  });

  it('reads an empty limit as unlimited', () => {
    expect([dailyLimit(''), dailyLimit(' '), dailyLimit('7'), dailyLimit('-2')]).toEqual([null, null, 7, 0]);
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

describe('costs', () => {
  const sums = { questions: 2, input_tokens: 1200, output_tokens: 300, cache_read_tokens: 0, cache_write_tokens: 0, cost: '0.01080000' };
  const stats = {
    since: '2026-11-10',
    totals: sums,
    by_day: [{ ...sums, day: '2026-12-09' }],
    by_user: [{ ...sums, email: 'ann@x.be' }],
    by_model: [{ ...sums, kind: 'ask', model: 'claude-opus-5-5', calls: 2 }],
  };
  const question = { id: 7, created_at: '2026-12-09T12:00:00Z', email: 'ann@x.be', text: 'Who splashes?', calls: 2, input_tokens: 600, output_tokens: 150, cache_read_tokens: 0, cache_write_tokens: 0, cost: '0.00540000' };

  it('writes dollars, or a dash without a price', () => {
    expect(usd('0.01080000')).toBe('$0.0108');
    expect(usd('12.5')).toBe('$12.50');
    expect(usd(null)).toBe('—');
  });

  it('shows the totals, the accounts and each question with its cost', async () => {
    const t = await setup(CostsComponent);
    await t.answer('/admin/usage/', stats);
    await t.answer('/admin/usage/questions/', page([question]));
    const text = t.el.textContent!;
    expect(text).toContain('$0.0108');
    expect(text).toContain('$0.0054');
    expect(text).toContain('ann@x.be');
    expect(text).toContain('Who splashes?');
  });

  it('changes the period', async () => {
    const t = await setup(CostsComponent);
    await t.answer('/admin/usage/', stats);
    await t.answer('/admin/usage/questions/', page([]));
    t.click('.days-7 button');
    const req = t.http.expectOne((r) => r.url.endsWith('/admin/usage/'));
    expect(req.request.params.get('days')).toBe('7');
  });
});
