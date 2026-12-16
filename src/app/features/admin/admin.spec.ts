import { HttpTestingController } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { ConfirmationService } from '@openng/optimus-ui/api';

import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { AuthService } from '../../core/auth/auth.service';
import { formatLocalDate } from '../../core/i18n/local-date';
import { adminGuard } from './admin.guard';
import { CostsComponent, usd } from './costs.component';
import { plain } from './plain';
import { FeedbackComponent } from './feedback.component';
import { GlossaryComponent } from './glossary.component';
import { InterpretationsComponent, articleTree } from './interpretations.component';
import { renumber, renumberings } from './renumber';
import { Article } from '../../api';
import { PlansComponent, dailyLimit } from './plans.component';
import { UsersComponent, statusOf } from './users.component';
import { POLL_MS, VersionsComponent, embeddingRunning, filterVersions } from './versions.component';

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
  // The whole document: Optimus dialogs may be appended to the body.
  const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
  const type_ = (selector: string, value: string) => {
    const input = $<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const pick = (selector: string, value: string) => {
    const select = $<HTMLSelectElement>(selector)!;
    select.value = [...select.options].find((o) => o.value.endsWith(value))!.value;
    select.dispatchEvent(new Event('change'));
  };
  const submit = (selector: string) => $(selector)!.dispatchEvent(new Event('submit'));
  const click = async (selector: string) => {
    $(selector)!.closest('button')!.click();
    await flush();
  };
  await flush();
  return { el, $, http, flush, answer, type: type_, pick, submit, click };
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
  it('invites a user from the dialog', async () => {
    const t = await setup(UsersComponent);
    await t.answer('/admin/users/', page([]));
    expect(t.$('form.invite')).toBeNull();
    await t.click('.add button');
    t.type('#u-email', ' ann@x.be ');
    t.submit('form.invite');
    const req = t.http.expectOne(`${ADMIN}users/`);
    expect([req.request.method, req.request.body]).toEqual(['POST', { email: 'ann@x.be', ui_language: 'fr' }]);
    req.flush({ code: 'account_exists' }, { status: 400, statusText: 'x' });
    await t.flush();
    expect(t.$('p-dialog [role=alert]')!.textContent).toContain('existe déjà');
  });

  it('filters the accounts on the server', async () => {
    const t = await setup(UsersComponent);
    await t.answer('/admin/plans/', [{ id: 3, name: 'Pro', daily_questions: 50, is_default: false, users: 0 }]);
    await t.answer('/admin/users/', page([]));
    t.pick('select.status-filter', 'invited');
    let req = t.http.expectOne((r) => r.url.endsWith('/admin/users/'));
    expect([req.request.params.get('status'), req.request.params.get('plan')]).toEqual(['invited', null]);
    req.flush(page([]));
    t.pick('select.plan-filter', '3');
    req = t.http.expectOne((r) => r.url.endsWith('/admin/users/'));
    expect(req.request.params.get('plan')).toBe('3');
    req.flush(page([]));
    t.type('input[name=q]', ' ann ');
    t.submit('form.search');
    req = t.http.expectOne((r) => r.url.endsWith('/admin/users/'));
    expect([req.request.params.get('q'), req.request.params.get('status'), req.request.params.get('page')]).toEqual(['ann', 'invited', '1']);
  });

  it('blocks a user, never the superadmin', async () => {
    const t = await setup(UsersComponent);
    const ann = { id: 4, email: 'ann@x.be', invited: false, is_active: true, is_superuser: false };
    await t.answer('/admin/users/', page([{ ...ann, id: 1, is_superuser: true }, ann]));
    expect(t.el.querySelectorAll('.block').length).toBe(1);
    expect(t.el.querySelectorAll('.delete').length).toBe(1);
    await t.click('.block button');
    const req = await t.answer('/admin/users/4/', { ...ann, is_active: false });
    expect(req.body).toEqual({ is_active: false });
    expect(t.el.querySelector('.unblock')).not.toBeNull();
    expect(t.el.querySelector('td.status')!.textContent).toContain('Actif');
  });

  it('shows an invitation as invited', () => {
    const a = { id: 4, email: 'a@x.be', invited: true, is_active: true } as never;
    expect([statusOf(a), statusOf({ ...(a as object), is_active: false } as never)]).toEqual(['invited', 'blocked']);
  });

  it("writes a plan's end date the way the UI language does", async () => {
    const t = await setup(UsersComponent);
    const ann = { id: 4, email: 'ann@x.be', first_name: 'Ann', last_name: '', invited: false, is_active: true, is_superuser: false, plan: 3, plan_until: '2031-01-31', plan_in_force: 'Pro', questions_today: 3 };
    await t.answer('/admin/plans/', [{ id: 3, name: 'Pro', daily_questions: 50, is_default: false, users: 0 }]);
    await t.answer('/admin/users/', page([ann]));
    expect(t.el.querySelector('tbody')!.textContent).toContain(formatLocalDate('2031-01-31', 'fr', 'date'));
    expect(t.el.querySelector('tbody')!.textContent).not.toContain('2031-01-31');
  });

  it('edits an account in the dialog, sending only what changed', async () => {
    const t = await setup(UsersComponent);
    const ann = { id: 4, email: 'ann@x.be', first_name: 'Ann', last_name: '', invited: false, is_active: true, is_superuser: false, plan: null, plan_until: null, plan_in_force: 'Gratuit', questions_today: 3 };
    await t.answer('/admin/plans/', [{ id: 3, name: 'Pro', daily_questions: 50, is_default: false, users: 0 }]);
    await t.answer('/admin/users/', page([ann]));
    expect(t.el.querySelector('tbody')!.textContent).toContain('Gratuit');
    await t.click('.edit button');
    expect(t.$<HTMLInputElement>('#u-first')!.value).toBe('Ann');
    t.type('#u-last', ' Lee ');
    t.pick('#u-plan', '3');
    t.type('#u-until', '2031-01-31');
    await t.flush();
    t.submit('form.account');
    const req = await t.answer('/admin/users/4/', { ...ann, last_name: 'Lee', plan: 3, plan_until: '2031-01-31', plan_in_force: 'Pro' });
    expect([req.method, req.body]).toEqual(['PATCH', { last_name: 'Lee', plan: 3, plan_until: '2031-01-31' }]);
    expect(t.el.querySelector('tbody')!.textContent).toContain('Pro');
    expect(t.$('form.account')).toBeNull();
  });

  it('deletes an account after confirming', async () => {
    const t = await setup(UsersComponent);
    const ann = { id: 4, email: 'ann@x.be', invited: false, is_active: true, is_superuser: false };
    await t.answer('/admin/users/', page([ann]));
    const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
    await t.click('.delete button');
    t.http.expectNone(`${ADMIN}users/4/`);
    confirm.mock.calls[0][0].accept!();
    const req = t.http.expectOne(`${ADMIN}users/4/`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await t.flush();
    expect(t.el.querySelector('tbody')!.textContent).not.toContain('ann@x.be');
  });

  it('says why an account cannot be deleted', async () => {
    const t = await setup(UsersComponent);
    const ann = { id: 4, email: 'ann@x.be', invited: false, is_active: true, is_superuser: false };
    await t.answer('/admin/users/', page([ann]));
    const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
    await t.click('.delete button');
    confirm.mock.calls[0][0].accept!();
    t.http.expectOne(`${ADMIN}users/4/`).flush({ code: 'cannot_delete_self' }, { status: 400, statusText: 'x' });
    await t.flush();
    expect(t.el.querySelector('[role=alert]')!.textContent).toContain('votre propre compte');
  });

  it('adds, filters and edits the plans', async () => {
    const t = await setup(PlansComponent);
    const free = { id: 1, name: 'Gratuit', daily_questions: 5, is_default: true, position: 0, users: 2 };
    const pro = { id: 3, name: 'Pro', daily_questions: 50, is_default: false, position: 2, users: 0 };
    const ultimate = { ...pro, id: 4, name: 'Ultimate', daily_questions: null };
    await t.answer('/admin/plans/', [free, ultimate]);
    expect(t.el.textContent).toContain('Illimité');
    expect(t.el.querySelectorAll('.make-default').length).toBe(1);
    t.type('input.filter', 'ULTI');
    await t.flush();
    expect(t.el.querySelectorAll('tbody tr').length).toBe(1);
    t.type('input.filter', 'nothing');
    await t.flush();
    expect(t.el.querySelector('tbody')!.textContent).toContain('Aucun résultat');
    t.type('input.filter', '');
    await t.flush();
    expect(t.$('form.plan-form')).toBeNull();
    await t.click('.add button');
    t.type('#p-name', ' Club ');
    t.type('#p-daily', '20');
    t.submit('form.plan-form');
    const req = t.http.expectOne(`${ADMIN}plans/`);
    expect([req.request.method, req.request.body]).toEqual(['POST', { name: 'Club', daily_questions: 20 }]);
    req.flush({ ...pro, id: 5, name: 'Club', daily_questions: 20 });
    await t.answer('/admin/plans/', [free, ultimate]);
    expect(t.$('form.plan-form')).toBeNull();
    await t.click('tbody tr:nth-child(2) .edit button');
    expect(t.$<HTMLInputElement>('#p-name')!.value).toBe('Ultimate');
    t.type('#p-daily', '100');
    t.submit('form.plan-form');
    const edited = t.http.expectOne((r) => r.url.endsWith('/admin/plans/4/'));
    expect([edited.request.method, edited.request.body]).toEqual(['PATCH', { name: 'Ultimate', daily_questions: 100 }]);
    edited.flush({ ...ultimate, daily_questions: 100 });
    await t.answer('/admin/plans/', [free, ultimate]);
    await t.click('.make-default button');
    const made = t.http.expectOne((r) => r.url.endsWith('/admin/plans/4/'));
    expect([made.request.method, made.request.body]).toEqual(['PATCH', { is_default: true }]);
  });

  it('deletes a plan after confirming', async () => {
    const t = await setup(PlansComponent);
    await t.answer('/admin/plans/', [{ id: 3, name: 'Pro', daily_questions: 50, is_default: false, position: 2, users: 0 }]);
    const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
    await t.click('.delete button');
    confirm.mock.calls[0][0].accept!();
    expect(t.http.expectOne(`${ADMIN}plans/3/`).request.method).toBe('DELETE');
  });

  it('reads an empty limit as unlimited', () => {
    expect([dailyLimit(''), dailyLimit(' '), dailyLimit('7'), dailyLimit('-2')]).toEqual([null, null, 7, 0]);
  });

  it('handles a reported answer', async () => {
    const t = await setup(FeedbackComponent);
    const row = { id: 2, email: 'u@x.be', question: 'q', answer: 'a', comment: '', handled: false, created_at: '2030-01-01T00:00:00Z', citations: [] };
    await t.answer('/admin/feedback/', page([row]));
    await t.click('.handle button');
    const req = await t.answer('/admin/feedback/2/', { ...row, handled: true });
    expect(req.body).toEqual({ handled: true });
    expect(t.el.querySelector('.card--done')).not.toBeNull();
  });

  it('filters, adds and edits the glossary terms in a dialog', async () => {
    const t = await setup(GlossaryComponent);
    const tm = { id: 1, term_fr: 'temps mort', synonyms_fr: ['pause'], terms_en: ['timeout'], active: true };
    const ex = { id: 2, term_fr: 'exclusion', synonyms_fr: [], terms_en: ['exclusion foul'], active: true };
    await t.answer('/admin/glossary/', [tm, ex]);
    expect(t.el.querySelectorAll('tbody tr').length).toBe(2);
    // The filter reads the French term, its synonyms and the English.
    t.type('input.filter', 'PAUSE');
    await t.flush();
    expect(t.el.querySelectorAll('tbody tr').length).toBe(1);
    t.type('input.filter', 'foul');
    await t.flush();
    expect(t.el.querySelector('tbody')!.textContent).toContain('exclusion');
    t.type('input.filter', 'nothing');
    await t.flush();
    expect(t.el.querySelector('tbody')!.textContent).toContain('Aucun résultat');
    t.type('input.filter', '');
    await t.flush();

    // Add: no form until « Ajouter » opens the dialog.
    expect(t.$('form.glossary-form')).toBeNull();
    await t.click('.add button');
    t.type('#g-fr', 'temps mort');
    t.type('#g-en', 'timeout, , time-out');
    t.submit('form.glossary-form');
    const req = t.http.expectOne(`${ADMIN}glossary/`);
    expect([req.request.method, req.request.body]).toEqual(['POST', { term_fr: 'temps mort', synonyms_fr: [], terms_en: ['timeout', 'time-out'] }]);
    req.flush({ ...tm, id: 3 });
    await t.answer('/admin/glossary/', [tm, ex]);
    expect(t.$('form.glossary-form')).toBeNull();

    // Edit: the dialog opens filled.
    await t.click('tbody tr:nth-child(2) .edit button');
    expect(t.$<HTMLInputElement>('#g-fr')!.value).toBe('exclusion');
    t.type('#g-syn', 'brutalité');
    t.submit('form.glossary-form');
    const edited = t.http.expectOne((r) => r.url.endsWith('/admin/glossary/2/'));
    expect([edited.request.method, edited.request.body]).toEqual(['PATCH', { term_fr: 'exclusion', synonyms_fr: ['brutalité'], terms_en: ['exclusion foul'] }]);
    edited.flush({ code: 'x' }, { status: 400, statusText: 'x' });
    await t.flush();
    // A refused edit keeps the dialog open, its error inside.
    expect(t.$('p-dialog [role=alert]')).not.toBeNull();
  });

  it('builds the article tree from the parents, an appendix apart', () => {
    const arts = [
      { id: 1, number: '2', title: 'FIELD', section: '', parent: null, text: '' },
      { id: 2, number: '2.1', title: 'Size', section: '', parent: 1, text: '' },
      { id: 3, number: '2.1.1', title: '', section: '', parent: 2, text: 'Thirty metres' },
      { id: 4, number: 'A.1', title: 'Caps', section: 'Appendix A', parent: null, text: '' },
    ];
    const tree = articleTree(arts as Article[]);
    expect(tree.map((n) => n.label)).toEqual(['2 FIELD', 'Appendix A']);
    expect(tree[0].children![0].children![0]).toMatchObject({ key: '3', label: '2.1.1 Thirty metres', leaf: true });
    expect(tree[1].selectable).toBe(false);
    expect(tree[1].children![0]).toMatchObject({ key: '4', label: 'A.1 Caps' });
  });

  it('attaches an interpretation to the articles ticked in the tree', async () => {
    // jsdom has no matchMedia; the overlay asks it whether the screen is small.
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const t = await setup(InterpretationsComponent);
    await t.answer('/admin/interpretations/', page([]));
    await t.answer('/rules/', [{ id: 1, source: 'WA', edition: '2030', language: 'en' }]);
    await t.answer('/rules/1/', {
      articles: [
        { id: 49, number: '2', title: 'FIELD', section: '', parent: null, text: '' },
        { id: 50, number: '2.1', title: 'T', section: '', parent: 49, text: '' },
        { id: 51, number: '2.2', title: 'U', section: '', parent: 49, text: '' },
      ],
    });
    // Folded away until « Ajouter ».
    expect(t.$('#i-title')).toBeNull();
    t.$<HTMLElement>('.add-open button')!.click();
    await t.flush();
    t.type('#i-title', 'Case 7');
    t.type('#i-text', 'Juggling');
    t.submit('form');
    t.http.expectNone(`${ADMIN}interpretations/`);
    t.$('p-treeselect')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await t.flush();
    const node = (label: string) =>
      [...document.body.querySelectorAll<HTMLElement>('.p-tree-node-content')].find((e) => e.textContent!.includes(label))!;
    node('2 FIELD').querySelector<HTMLElement>('.p-tree-node-toggle-button')!.click();
    await t.flush();
    node('2.2 U').click();
    await t.flush();
    node('2.1 T').click();
    await t.flush();
    // The chapter is not ticked with them, nor would it tick them.
    expect([...t.el.querySelectorAll('.found')].map((e) => e.textContent!.trim())).toEqual(['2.1 T', '2.2 U']);
    t.submit('form');
    const req = t.http.expectOne(`${ADMIN}interpretations/`);
    expect(req.request.body).toEqual({ title: 'Case 7', text: 'Juggling', origin: '', articles: [50, 51] });
    req.flush({ id: 8, title: 'Case 7', text: 'Juggling', status: 'validated' });
    await t.flush();
    // Saved: folded away again.
    expect(t.$('#i-title')).toBeNull();
  });

  it('edits an interpretation, its articles too', async () => {
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const t = await setup(InterpretationsComponent);
    const note = {
      id: 7, articles: [51, 50], version: 2, version_label: 'FRBN 2030 (fr)', title: 'Case 7', text: 'Juggling', origin: '', date: null,
      article_links: [{ id: 50, number: '2.1', title: 'T' }, { id: 51, number: '2.2', title: 'U' }], translations: [],
    };
    await t.answer('/admin/interpretations/', page([note]));
    await t.answer('/rules/', [{ id: 1, source: 'WA', edition: '2030', language: 'en' }, { id: 2, source: 'FRBN', edition: '2030', language: 'fr' }]);
    await t.answer('/rules/1/', { articles: [] });
    expect(t.el.querySelector('article.card .muted')!.textContent).toContain('FRBN 2030 (fr) · 2.1, 2.2');
    t.el.querySelector<HTMLElement>('article.card p-button button')!.click();
    await t.answer('/rules/2/', {
      articles: [
        { id: 49, number: '2', title: 'FIELD', section: '', parent: null, text: '' },
        { id: 50, number: '2.1', title: 'T', section: '', parent: 49, text: '' },
        { id: 51, number: '2.2', title: 'U', section: '', parent: 49, text: '' },
      ],
    });
    expect([...t.el.querySelectorAll('.found')].map((e) => e.textContent!.trim())).toEqual(['2.1 T', '2.2 U']);
    t.submit('form');
    const req = t.http.expectOne(`${ADMIN}interpretations/7/`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ title: 'Case 7', text: 'Juggling', origin: '', articles: [50, 51] });
  });

  it('carries an interpretation over to the new edition, the articles compared', async () => {
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const t = await setup(InterpretationsComponent);
    const note = {
      id: 7, articles: [50, 51], version: 1, version_label: 'WA 2030 (en)', title: 'Case 7', text: 'Juggling', origin: 'B3', date: null,
      article_links: [{ id: 50, number: '2.1', title: 'T' }, { id: 51, number: '2.2', title: 'U' }], state: 'to_carry', carried_to: null, translations: [],
    };
    await t.answer('/admin/interpretations/', page([note]));
    await t.answer('/rules/', [{ id: 2, source: 'WA', edition: '2034', language: 'en' }]);
    await t.answer('/rules/2/', { articles: [] });
    expect(t.el.querySelector('article.card p-tag')!.textContent).toContain('À reporter');
    // Only the ones to carry over.
    t.pick('select.state-filter', 'to_carry');
    const listed = t.http.expectOne((r) => r.url.endsWith('/admin/interpretations/'));
    expect(listed.request.params.get('state')).toBe('to_carry');
    listed.flush(page([note]));
    await t.flush();
    await t.click('.carry button');
    await t.answer('/admin/interpretations/7/carry/', {
      target: { id: 2, label: 'WA 2034 (en)' },
      articles: [
        { number: '2.1', old: { id: 50, number: '2.1', title: 'T', text: 'Out.' }, new: { id: 60, number: '2.1', title: 'T', text: 'Out for 20 s.' }, changed: true, suggestions: [], choice: 60 },
        { number: '2.2', old: { id: 51, number: '2.2', title: 'U', text: 'Kick.' }, new: null, changed: true, suggestions: [], choice: null },
      ],
      references: [],
    });
    await t.answer('/rules/2/', {
      articles: [
        { id: 59, number: '2', title: 'FIELD', section: '', parent: null, text: '' },
        { id: 60, number: '2.1', title: 'T', section: '', parent: 59, text: '' },
      ],
    });
    const pairs = [...t.el.querySelectorAll('.pair')];
    expect(pairs[0].querySelector('.new')!.textContent).toContain('Out for 20 s.');
    expect(pairs[0].textContent).toContain('Modifié');
    expect(pairs[1].textContent).toContain('Absent');
    expect([...t.el.querySelectorAll('.found')].map((e) => e.textContent!.trim())).toEqual(['2.1 T']);
    t.submit('form');
    const req = t.http.expectOne(`${ADMIN}interpretations/7/carry/`);
    expect([req.request.method, req.request.body]).toEqual(['POST', { title: 'Case 7', text: 'Juggling', origin: 'B3', articles: [60] }]);
  });

  it('carries over with the moved articles ticked, the quoted numbers updated, or Claude\'s update', async () => {
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const t = await setup(InterpretationsComponent);
    const note = {
      id: 7, articles: [50, 51], version: 1, version_label: 'WA 2030 (en)', title: 'Kick (article 2.2)', text: 'As in 2.2 and art. 1.1; see 9.9.9.', origin: '', date: null,
      article_links: [{ id: 50, number: '2.1', title: 'T' }, { id: 51, number: '2.2', title: 'U' }], state: 'to_carry', carried_to: null, translations: [],
    };
    await t.answer('/admin/interpretations/', page([note]));
    await t.answer('/rules/', [{ id: 2, source: 'WA', edition: '2034', language: 'en' }]);
    await t.answer('/rules/2/', { articles: [] });
    await t.click('.carry button');
    await t.answer('/admin/interpretations/7/carry/', {
      target: { id: 2, label: 'WA 2034 (en)' },
      articles: [
        { number: '2.1', old: { id: 50, number: '2.1', title: 'T', text: 'Out.' }, new: { id: 60, number: '2.1', title: 'T', text: 'Out for 20 s.' }, changed: true, suggestions: [], choice: 60 },
        {
          number: '2.2', old: { id: 51, number: '2.2', title: 'U', text: 'Kick.' }, new: null, changed: true, choice: 62,
          suggestions: [
            { id: 62, number: '2.4', title: 'Kicks', text: 'Kick an opponent.', similarity: 0.93 },
            { id: 61, number: '2.3', title: 'Bites', text: 'Bite.', similarity: 0.61 },
          ],
        },
      ],
      references: [
        { number: '2.2', old: { id: 51, number: '2.2', title: 'U' }, new: { id: 62, number: '2.4', title: 'Kicks' }, similarity: 0.93 },
        { number: '1.1', old: { id: 40, number: '1.1', title: 'F' }, new: { id: 58, number: '1.1', title: 'F' }, similarity: null },
        { number: '9.9.9', old: null, new: null, similarity: null },
      ],
    });
    await t.answer('/rules/2/', {
      articles: [
        { id: 59, number: '2', title: 'FIELD', section: '', parent: null, text: '' },
        { id: 60, number: '2.1', title: 'T', section: '', parent: 59, text: '' },
        { id: 61, number: '2.3', title: 'Bites', section: '', parent: 59, text: '' },
        { id: 62, number: '2.4', title: 'Kicks', section: '', parent: 59, text: '' },
      ],
    });
    // The close match is proposed and ticked from the start, the weak one only proposed.
    const boxes = [...t.el.querySelectorAll<HTMLInputElement>('.suggestion input')];
    expect(t.el.querySelector('.suggestion')!.textContent).toContain('2.4 Kicks — 93 % de ressemblance');
    expect(boxes.map((b) => b.checked)).toEqual([true, false]);
    expect([...t.el.querySelectorAll('.found')].map((e) => e.textContent!.trim())).toEqual(['2.1 T', '2.4 Kicks']);
    // The quoted numbers: one changes, one stays, one has no match.
    const refs = [...t.el.querySelectorAll('.references li')].map((e) => e.textContent!.trim());
    expect(refs[0]).toBe('2.2 → 2.4');
    expect(refs[1]).toBe('1.1 : inchangé');
    expect(refs[2]).toContain('9.9.9 : aucune correspondance');
    // Ticking the other one instead: 2.2 follows what is ticked.
    boxes[0].click();
    await t.flush();
    boxes[1].click();
    await t.flush();
    expect(t.el.querySelector('.references li')!.textContent!.trim()).toBe('2.2 → 2.3');
    await t.click('.renumber button');
    expect(t.$<HTMLInputElement>('#i-title')!.value).toBe('Kick (article 2.3)');
    expect(t.$<HTMLTextAreaElement>('#i-text')!.value).toBe('As in 2.3 and art. 1.1; see 9.9.9.');
    // An article changed: Claude may propose the update, a draft opened in the form.
    await t.click('.propose-update button');
    const req = t.http.expectOne(`${ADMIN}interpretations/7/carry/draft/`);
    expect([req.request.method, req.request.body]).toEqual(['POST', { articles: [60, 61] }]);
    const draft = { ...note, id: 9, version: 2, version_label: 'WA 2034 (en)', articles: [60, 61], title: 'New', text: 'Updated.', state: 'current', status: 'draft', author: 'claude' };
    req.flush(draft);
    await t.flush();
    t.http.match((r) => r.url.endsWith('/summary/')).forEach((r) => r.flush({ to_carry: 1, drafts: 1, translations_stale: 0 }));
    t.http.match((r) => r.url.endsWith('/admin/interpretations/')).forEach((r) => r.flush(page([{ ...note, carried_to: 9 }, draft])));
    await t.answer('/rules/2/', { articles: [{ id: 60, number: '2.1', title: 'T', section: '', parent: null, text: '' }] });
    expect(t.$<HTMLInputElement>('#i-title')!.value).toBe('New');
    expect(t.el.querySelector('.validate')).not.toBeNull();
    // Still to carry over, its draft one click away.
    expect(t.el.querySelector('article.card .open-draft')).not.toBeNull();
  });

  it('shows the history of an interpretation, with what changed in the text', async () => {
    const t = await setup(InterpretationsComponent);
    const note = {
      id: 7, articles: [50], version: 1, version_label: 'WA 2030 (en)', title: 'Case 7', text: 'J', origin: '', date: null,
      article_links: [{ id: 50, number: '2.1', title: 'T' }], state: 'current', carried_to: null, translations: [],
    };
    await t.answer('/admin/interpretations/', page([note]));
    await t.answer('/rules/', []);
    await t.click('article.card .history button');
    const rev = { title: 'Case 7', origin: '', status: 'validated', version_label: 'WA 2030 (en)', articles: [{ id: 50, number: '2.1' }] };
    await t.answer('/admin/interpretations/7/history/', [
      { ...rev, id: 2, at: '2026-12-09T10:00:00Z', action: 'edit', user: 'admin@x.be', text: 'A player juggles twice.', diff: [{ op: 'equal', text: 'A player juggles ' }, { op: 'insert', text: 'twice' }, { op: 'delete', text: 'once' }, { op: 'equal', text: '.' }] },
      { ...rev, id: 1, at: '2026-12-08T10:00:00Z', action: 'create', user: null, text: 'A player juggles once.', diff: null },
    ]);
    const items = [...document.querySelectorAll('.revision')];
    expect(items.map((e) => e.querySelector('.head strong')!.textContent)).toEqual(['Modification', 'Création']);
    expect(items[1].textContent).toContain('auteur inconnu');
    // The latest is open, its changes marked.
    expect(items[0].querySelector('ins')!.textContent).toBe('twice');
    expect(items[0].querySelector('del')!.textContent).toBe('once');
    items[1].querySelector<HTMLElement>('.head')!.click();
    await t.flush();
    expect(document.querySelectorAll('.revision')[1].textContent).toContain('A player juggles once.');
  });

  it('explains how interpretations work in a dialog', async () => {
    const t = await setup(InterpretationsComponent);
    await t.answer('/admin/interpretations/', page([]));
    await t.answer('/rules/', []);
    expect(document.querySelector('.guide-example')).toBeNull();
    await t.click('.guide-open button');
    expect(document.querySelector('.p-dialog-title')!.textContent).toContain('comment ça marche');
    expect(document.querySelector('.guide-what h3')!.textContent).toContain("Qu'est-ce qu'une interprétation");
    expect(document.querySelectorAll('.guide-example li').length).toBe(5);
    expect(document.querySelector('.guide-edition')!.textContent).toContain('« À reporter »');
  });

  it('archives an interpretation to carry over', async () => {
    const t = await setup(InterpretationsComponent);
    const note = {
      id: 7, articles: [50], version: 1, version_label: 'WA 2030 (en)', title: 'Case 7', text: 'J', origin: '', date: null,
      article_links: [{ id: 50, number: '2.1', title: 'T' }], state: 'to_carry', carried_to: null, translations: [],
    };
    await t.answer('/admin/interpretations/', page([note]));
    await t.answer('/rules/', []);
    await t.click('.archive button');
    const req = await t.answer('/admin/interpretations/7/archive/', { ...note, state: 'archived' });
    expect(req.method).toBe('POST');
    expect(t.el.querySelector('.carry')).toBeNull();
    expect(t.el.querySelector('article.card p-tag')!.textContent).toContain('Archivée');
  });

  describe('translations', () => {
    const note = {
      id: 7, articles: [50, 51], version: 1, version_label: 'FRBN 2031 (fr)', title: 'Cas 7', text: 'J', origin: '', date: null,
      article_links: [{ id: 50, number: '2.1', title: 'T' }, { id: 51, number: '2.2', title: 'U' }], state: 'current', carried_to: null,
      status: 'validated', author: 'admin', group: 'g', translated_from: null, translation_stale: false,
      translations: [
        { id: 7, language: 'fr', status: 'validated', translation_stale: false },
        { id: 8, language: 'nl', status: 'draft', translation_stale: false },
        { id: 9, language: 'en', status: 'validated', translation_stale: true },
      ],
    };
    const versions = [
      { id: 1, source: 'FRBN', edition: '2031', language: 'fr' },
      { id: 2, source: 'FRBN', edition: '2031', language: 'nl' },
    ];

    it('shows the group of each card and proposes Claude\'s translations, missing numbers flagged', async () => {
      const t = await setup(InterpretationsComponent);
      await t.answer('/admin/interpretations/', page([note]));
      await t.answer('/rules/', versions);
      await t.answer('/rules/1/', { articles: [] });
      expect(t.el.querySelector('.languages')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('FR ✓ · NL ✎ · EN ⚠');
      await t.click('article.card .translate button');
      const req = t.http.expectOne(`${ADMIN}interpretations/7/translate/`);
      expect([req.request.method, req.request.body]).toEqual(['POST', {}]);
      req.flush([
        { version: 2, version_label: 'FRBN 2031 (nl)', language: 'nl', interpretation: { ...note, id: 10, status: 'draft' }, missing: ['2.2'] },
        { version: 3, version_label: 'FRBN 2031 (en)', language: 'en', interpretation: null, missing: ['2.1', '2.2'] },
      ]);
      await t.flush();
      t.http.match((r) => r.url.endsWith('/summary/')).forEach((r) => r.flush({ to_carry: 0, drafts: 1, translations_stale: 0 }));
      t.http.match((r) => r.url.endsWith('/admin/interpretations/')).forEach((r) => r.flush(page([note])));
      await t.flush();
      const items = [...t.el.querySelectorAll('.translated li')].map((e) => e.textContent!.replace(/\s+/g, ' '));
      expect(items[0]).toContain('FRBN 2031 (nl) : brouillon proposé');
      expect(items[0]).toContain('non liés : 2.2');
      expect(items[1]).toContain("aucun de ses articles n'y existe");
    });

    it('offers the translations once a draft is validated', async () => {
      window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
      const draft = { ...note, status: 'draft', author: 'claude', group: null, translations: [] };
      const t = await setup(InterpretationsComponent);
      await t.answer('/admin/interpretations/', page([draft]));
      await t.answer('/rules/', versions);
      await t.answer('/rules/1/', { articles: [] });
      await t.click('article.card .p-button-text:has(.pi-pencil)');
      await t.answer('/rules/1/', { articles: [{ id: 50, number: '2.1', title: 'T', section: '', parent: null, text: '' }] });
      expect(t.el.querySelector('.translate-offer')).toBeNull();
      await t.click('.validate button');
      await t.answer('/admin/interpretations/7/validate/', { ...note, translations: [] });
      expect(t.el.querySelector('.translate-offer')!.textContent).toContain('Proposer ses traductions');
      await t.click('.translate-propose button');
      expect(t.http.expectOne(`${ADMIN}interpretations/7/translate/`).request.body).toEqual({});
    });

    it('lists the translations to review and proposes one again from its original', async () => {
      const stale = { ...note, id: 9, version: 3, version_label: 'FRBN 2031 (en)', translated_from: 7, translation_stale: true };
      const t = await setup(InterpretationsComponent);
      await t.answer('/admin/interpretations/', page([]));
      await t.answer('/rules/', versions);
      await t.answer('/rules/1/', { articles: [] });
      t.pick('.state-filter', 'stale');
      await t.flush();
      const list = t.http.expectOne((r) => r.url.endsWith('/admin/interpretations/'));
      expect(list.request.params.get('translation')).toBe('stale');
      list.flush(page([stale]));
      await t.flush();
      expect(t.el.querySelector('article.card .stale')!.textContent).toContain('Traduction à revoir');
      await t.click('article.card .repropose button');
      const req = t.http.expectOne(`${ADMIN}interpretations/7/translate/`);
      expect(req.request.body).toEqual({ versions: [3] });
    });
  });

  it('writes the validity dates the way the UI language does', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/versions/', [{ ...V, valid_from: '2030-01-01', valid_to: '2033-12-31' }]);
    const text = t.el.querySelector('tbody')!.textContent!;
    expect(text).toContain(`${formatLocalDate('2030-01-01', 'fr', 'date')} → ${formatLocalDate('2033-12-31', 'fr', 'date')}`);
    expect(text).not.toContain('2030-01-01');
  });

  it('imports a file from the dialog, no preview', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/versions/', []);
    await t.answer('/admin/sources/', [{ id: 3, name: 'WA' }]);
    expect(t.$('p-fileupload')).toBeNull();
    await t.click('.add button');
    const input = t.$<HTMLInputElement>('p-fileupload input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.md')] });
    input.dispatchEvent(new Event('change'));
    t.type('#v-edition', '2031');
    t.type('#v-from', '2031-01-01');
    await t.flush();
    expect(t.$<HTMLButtonElement>('.import-go button')!.disabled).toBe(false);
    t.submit('form.import');
    const req = t.http.expectOne((r) => r.url.endsWith('/admin/versions/'));
    const body = req.request.body as FormData;
    expect([body.get('source'), body.get('language'), body.get('edition'), body.get('valid_from'), body.get('valid_to'), (body.get('file') as File).name]).toEqual(['3', 'fr', '2031', '2031-01-01', null, 'a.md']);
    req.flush(V);
    await t.answer('/admin/versions/', [V]);
    expect(t.$('form.import')).toBeNull();
  });

  it('says why a file is refused', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/versions/', []);
    await t.answer('/admin/sources/', [{ id: 3, name: 'WA' }]);
    await t.click('.add button');
    expect(t.$<HTMLButtonElement>('.import-go button')!.disabled).toBe(true);
    const input = t.$<HTMLInputElement>('p-fileupload input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.md')] });
    input.dispatchEvent(new Event('change'));
    t.type('#v-edition', '2031');
    await t.flush();
    expect(t.$('.look')).toBeNull();
    t.submit('form.import');
    t.http.expectOne((r) => r.url.endsWith('/admin/versions/')).flush({ code: 'invalid_file', detail: 'No numbered article was found.' }, { status: 400, statusText: 'Bad Request' });
    await t.flush();
    expect(t.$('.error-detail')!.textContent).toContain('No numbered article was found.');
    await t.click('.add-source button');
    expect(t.$('.error-detail')).toBeNull();
  });

  it('adds a source from the import dialog, then goes back to it', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/versions/', []);
    await t.answer('/admin/sources/', [{ id: 3, name: 'WA' }]);
    // Not in the toolbar: next to the « Source » list of the import.
    expect(t.$('.add-source')).toBeNull();
    await t.click('.add button');
    const input = t.$<HTMLInputElement>('p-fileupload input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.md')] });
    input.dispatchEvent(new Event('change'));
    await t.click('.add-source button');
    expect(t.$('form.import')).toBeNull();
    t.type('#s-name', 'FRBN');
    t.type('#s-slug', 'frbn');
    t.submit('form.source');
    const req = t.http.expectOne(`${ADMIN}sources/`);
    expect(req.request.body).toEqual({ name: 'FRBN', slug: 'frbn', priority: 0 });
    req.flush({ id: 4, name: 'FRBN', slug: 'frbn', priority: 0 });
    await t.answer('/admin/sources/', [{ id: 3, name: 'WA' }, { id: 4, name: 'FRBN' }]);
    // Back on the import: the new source picked, the file still chosen.
    expect(t.$('form.import')).not.toBeNull();
    expect(t.$<HTMLSelectElement>('#v-source')!.selectedOptions[0].textContent).toContain('FRBN');
    expect(t.$('p-fileupload')!.textContent).toContain('a.md');
  });

  it('cancelling a new source goes back to the import', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/versions/', []);
    await t.answer('/admin/sources/', [{ id: 3, name: 'WA' }]);
    await t.click('.add button');
    await t.click('.add-source button');
    await t.click('form.source .cancel button');
    expect(t.$('form.import')).not.toBeNull();
  });

  it('filters the versions', async () => {
    const t = await setup(VersionsComponent);
    const other = { ...V, id: 2, source: 4, source_name: 'FRBN', edition: '2024', language: 'fr', active: true };
    await t.answer('/admin/versions/', [V, other]);
    await t.answer('/admin/sources/', [{ id: 3, name: 'WA' }, { id: 4, name: 'FRBN' }]);
    const rows = () => t.el.querySelectorAll('tbody tr').length;
    expect(rows()).toBe(2);
    t.pick('select.state-filter', 'in_force');
    await t.flush();
    expect(t.el.querySelector('tbody')!.textContent).toContain('FRBN');
    expect(rows()).toBe(1);
    t.pick('select.state-filter', '');
    t.pick('select.language-filter', 'en');
    await t.flush();
    expect(t.el.querySelector('tbody')!.textContent).toContain('WA 2030');
    expect(rows()).toBe(1);
  });

  it('filters on text, source, language and state', () => {
    const list = [V, { ...V, id: 2, source: 4, source_name: 'FRBN', edition: '2024', language: 'fr', active: true }] as never[];
    const none = { q: '', source: null, language: '', state: '' };
    const ids = (f: object) => filterVersions(list, { ...none, ...f }).map((v) => v.id);
    expect(ids({})).toEqual([1, 2]);
    expect(ids({ q: 'frbn 20' })).toEqual([2]);
    expect(ids({ q: 'a.md' })).toEqual([1, 2]);
    expect(ids({ source: 3 })).toEqual([1]);
    expect(ids({ language: 'fr' })).toEqual([2]);
    expect(ids({ state: 'ready' })).toEqual([1]);
    expect(ids({ state: 'in_force' })).toEqual([2]);
  });

  it('edits the metadata of a version', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/versions/', [{ ...V, valid_from: null, valid_to: null }]);
    await t.answer('/admin/sources/', []);
    await t.click('.edit button');
    expect(t.$<HTMLInputElement>('#e-edition')!.value).toBe('2030');
    t.type('#e-edition', '2030b');
    t.type('#e-to', '2031-12-31');
    await t.flush();
    t.submit('form.version');
    const req = await t.answer('/admin/versions/1/', { ...V, edition: '2030b', valid_to: '2031-12-31' });
    expect([req.method, req.body]).toEqual(['PATCH', { edition: '2030b', valid_to: '2031-12-31' }]);
    expect(t.el.querySelector('tbody')!.textContent).toContain('WA 2030b');
    expect(t.$('form.version')).toBeNull();
  });

  it('keeps the dialog open on a refused edit', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/versions/', [V]);
    await t.answer('/admin/sources/', []);
    await t.click('.edit button');
    t.type('#e-edition', '2031');
    t.submit('form.version');
    t.http.expectOne(`${ADMIN}versions/1/`).flush({ code: 'version_exists' }, { status: 400, statusText: 'x' });
    await t.flush();
    expect(t.$('p-dialog [role=alert]')!.textContent).toContain('déjà cette édition');
    expect(t.$('form.version')).not.toBeNull();
  });

  it('puts a version in force, indexes it, deletes it', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/sources/', []);
    await t.answer('/admin/versions/', [V]);
    await t.click('.switch button');
    expect((await t.answer('/admin/versions/1/', V)).body).toEqual({ active: true });
    await t.answer('/admin/versions/', [V]);
    await t.click('.embed button');
    await t.answer('/versions/1/embed/', V);
    await t.answer('/admin/versions/', [V]);
    const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
    await t.click('.delete button');
    expect(confirm).toHaveBeenCalledOnce();
    t.http.expectNone(`${ADMIN}versions/1/`);
    confirm.mock.calls[0][0].accept!();
    expect(t.http.expectOne(`${ADMIN}versions/1/`).request.method).toBe('DELETE');
  });

  it('shows a running job and reads the list again until it ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const t = await setup(VersionsComponent);
      await t.answer('/admin/sources/', []);
      const job = { state: 'running', done: 64, total: 200, updated_at: '2026-12-09T10:00:00Z', error: '' };
      await t.answer('/admin/versions/', [{ ...V, embedding: job }]);
      expect(t.el.querySelector('.job.running')!.textContent).toContain('Indexation : 64 / 200');
      expect(t.el.querySelector('progress')!.value).toBe(64);
      // Running: no button to start it twice.
      expect(t.$('.embed')).toBeNull();
      t.http.expectNone((r) => r.url.endsWith('/admin/versions/'));
      vi.advanceTimersByTime(POLL_MS);
      await t.answer('/admin/versions/', [{ ...V, missing_embeddings: 0, embedding: { ...job, state: 'done', done: 200 } }]);
      expect(t.el.querySelector('.job.done')!.textContent).toContain('Indexation terminée');
      vi.advanceTimersByTime(POLL_MS * 3);
      t.http.expectNone((r) => r.url.endsWith('/admin/versions/'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('relaunches a failed job, telling why it failed', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/sources/', []);
    const job = { state: 'failed', done: 64, total: 200, updated_at: '2026-12-09T10:00:00Z', error: 'embedding_interrupted' };
    await t.answer('/admin/versions/', [{ ...V, embedding: job }]);
    expect(t.el.querySelector('.job.failed')!.textContent).toContain('interrompue');
    await t.click('.relaunch button');
    const req = await t.answer('/versions/1/embed/', { ...V, embedding: { ...job, state: 'running', done: 0, error: '' } });
    expect(req.method).toBe('POST');
    await t.answer('/admin/versions/', [{ ...V, embedding: { ...job, state: 'running', done: 0, error: '' } }]);
    expect(t.$('.relaunch')).toBeNull();
    expect(t.el.querySelector('.job.running')).not.toBeNull();
  });

  it('says so when a job is already running', async () => {
    const t = await setup(VersionsComponent);
    await t.answer('/admin/sources/', []);
    await t.answer('/admin/versions/', [V]);
    await t.click('.embed button');
    t.http.expectOne(`${ADMIN}versions/1/embed/`).flush({ code: 'embedding_running' }, { status: 409, statusText: 'x' });
    await t.flush();
    expect(t.$('[role=alert]')!.textContent).toContain('déjà en cours');
  });

  it('knows when a job runs', () => {
    const job = { state: 'running', done: 0, total: 1, updated_at: '', error: '' };
    expect(embeddingRunning([V, { ...V, embedding: job }] as never[])).toBe(true);
    expect(embeddingRunning([V, { ...V, embedding: { ...job, state: 'failed' } }] as never[])).toBe(false);
  });
});

describe('costs', () => {
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const sums = { questions: 2, input_tokens: 1200, output_tokens: 300, cache_read_tokens: 0, cache_write_tokens: 0, cost: '0.01080000' };
  const stats = {
    since: day(-1),
    totals: sums,
    by_day: [{ ...sums, day: day(0) }],
    by_user: [{ ...sums, user: 4, email: 'ann@x.be' }],
    by_model: [{ ...sums, kind: 'ask', model: 'claude-opus-5-5', calls: 2 }],
  };
  const question = { id: 7, created_at: '2026-12-09T12:00:00Z', user: 4, email: 'ann@x.be', text: 'Who splashes?', calls: 2, input_tokens: 600, output_tokens: 150, cache_read_tokens: 0, cache_write_tokens: 0, cost: '0.00540000' };
  const questions = (t: { http: HttpTestingController }) => t.http.expectOne((r) => r.url.endsWith('/admin/usage/questions/'));
  const tab = (t: { el: HTMLElement }, name: string) =>
    [...t.el.querySelectorAll<HTMLElement>('p-tab')].find((e) => e.textContent!.includes(name))!.click();

  async function open() {
    const t = await setup(CostsComponent);
    await t.answer('/admin/usage/', stats);
    questions(t).flush(page([question]));
    await t.flush();
    return t;
  }

  it('writes token counts grouped and right-aligned, dates on one line', async () => {
    const t = await open();
    const row = t.el.querySelector('p-tabpanel tbody tr')!;
    const cells = [...row.querySelectorAll('td')];
    expect(cells[0].classList).toContain('nowrap');
    expect(cells[2].textContent!.trim()).toBe((1200).toLocaleString());
    expect(cells[2].classList).toContain('num');
  });

  it('writes days and dates the way the UI language does', async () => {
    const t = await open();
    const dayCell = t.el.querySelector('p-tabpanel tbody tr td')!;
    expect(dayCell.textContent!.trim()).toBe(formatLocalDate(day(0), 'fr', 'date'));
    expect(dayCell.textContent).not.toContain(day(0));
    const ticks = [...t.el.querySelectorAll('app-bar-chart .tick')].map((e) => e.textContent!.trim());
    expect(ticks[0]).toBe(formatLocalDate(day(-1), 'fr', 'day'));
    tab(t, 'question');
    await t.flush();
    const cells = [...t.el.querySelectorAll('p-tabpanel tbody tr td')].map((e) => e.textContent!.trim());
    expect(cells).toContain(formatLocalDate(question.created_at, 'fr'));
    expect(cells).not.toContain('2026-12-09 12:00');
  });

  it('writes dollars, or a dash without a price', () => {
    expect(usd('0.01080000')).toBe('$0.0108');
    expect(usd('12.5')).toBe('$12.50');
    expect(usd(null)).toBe('—');
  });

  it('shows the totals and the cost per day as bars, with the tokens explained', async () => {
    const t = await open();
    expect(t.el.querySelector('.tiles')!.textContent).toContain('$0.0108');
    expect(t.el.querySelector('app-bar-chart')!.querySelectorAll('.bar').length).toBe(2); // yesterday and today
    expect(t.el.querySelector('[data-tip=input]')).not.toBeNull();
    expect(t.el.querySelector('[data-tip=output]')).not.toBeNull();
  });

  it('changes the period with the buttons', async () => {
    const t = await open();
    [...t.el.querySelectorAll<HTMLElement>('p-selectbutton p-togglebutton')].find((b) => b.textContent!.includes('7'))!.click();
    await t.flush();
    const req = t.http.expectOne((r) => r.url.endsWith('/admin/usage/'));
    expect(req.request.params.get('days')).toBe('7');
    expect(questions(t).request.params.get('days')).toBe('7');
  });

  it('goes from an account to its questions, and back', async () => {
    const t = await open();
    tab(t, 'Par compte');
    await t.flush();
    await t.click('.questions-of');
    const req = questions(t);
    expect(req.request.params.get('user')).toBe('4');
    req.flush(page([question]));
    await t.flush();
    expect(t.el.querySelector('.filter-user')!.textContent).toContain('ann@x.be');
    expect(t.el.textContent).toContain('Who splashes?');
    await t.click('.account-of');
    expect(t.el.querySelector('tr.focus')!.textContent).toContain('ann@x.be');
  });
});

describe('answers shown in the admin', () => {
  it('drop the [n] citation markers', () => {
    expect(plain('Yes [1]. No [2][3], see 2.1.')).toBe('Yes. No, see 2.1.');
  });
});

describe('renumber', () => {
  const pair = (number: string, newId: number | null, ...suggestions: [number, string][]) => ({
    number,
    old: { id: 1, number, title: '', text: '' },
    new: newId === null ? null : { id: newId, number, title: '', text: '' },
    changed: true,
    suggestions: suggestions.map(([id, n]) => ({ id, number: n, title: '', text: '', similarity: 0.9 })),
    choice: null,
  });
  const ref = (number: string, to: string | null) => ({ number, old: null, new: to === null ? null : { id: 0, number: to, title: '' }, similarity: null });

  it('maps its own numbers to what is ticked, the others as the API says', () => {
    const pairs = [pair('2.1', 10), pair('2.2', null, [12, '2.4'], [13, '2.3'])];
    const refs = [ref('2.1', '2.1'), ref('2.2', '2.4'), ref('5', '6'), ref('7.7.7', null)];
    expect(renumberings(refs, pairs, new Set([10, 13]))).toEqual([
      { number: '2.1', to: '2.1' },
      { number: '2.2', to: '2.3' },
      { number: '5', to: '6' },
      { number: '7.7.7', to: null },
    ]);
    // Nothing ticked for it: no mapping.
    expect(renumberings(refs, pairs, new Set())[0]).toEqual({ number: '2.1', to: null });
  });

  it('rewrites the numbers at once, never inside another number', () => {
    const changes = [{ number: '2.1', to: '2.2' }, { number: '2.2', to: '2.3' }, { number: '9', to: null }];
    expect(renumber('Art. 2.1 and 2.2, not 12.1, 2.1.3 nor 2.10; 9.', changes)).toBe('Art. 2.2 and 2.3, not 12.1, 2.1.3 nor 2.10; 9.');
    expect(renumber('Article 2.1.', changes)).toBe('Article 2.2.');
    expect(renumber('Same text.', [])).toBe('Same text.');
  });
});
