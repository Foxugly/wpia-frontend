import { HttpTestingController } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { formatLocalDate } from '../../core/i18n/local-date';
import { InterpretationsComponent } from './interpretations.component';
import { QuestionCountsService } from './question-counts.service';
import { QuestionsComponent } from './questions.component';
import { formatExpected, parseExpected } from './replay.component';

const ADMIN = `${API}/api/v1/admin/`;
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results });
const GAP = {
  id: 8,
  created_at: '2030-01-01T10:00:00Z',
  question_id: 7,
  email: 'ann@x.be',
  question: 'Who splashes?',
  answer: 'Not covered.',
  reasons: ['not_covered', 'feedback'],
  comment: 'Wrong',
  unread_citations: [],
  handled: false,
  citations: [
    { position: 1, label: 'WA 2.2', article: 50, version: 1 },
    { position: 2, label: 'gone', article: null, version: null },
  ],
};

async function setup(type: Type<unknown>, url = '/') {
  localStorage.setItem('lang', 'fr');
  TestBed.configureTestingModule({ providers: featureTestProviders([{ path: '**', children: [] }]) });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(type);
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const flush = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const list = () => http.expectOne((r) => r.url === `${ADMIN}questions/`);
  const pick = async (selector: string, value: string) => {
    const select = el.querySelector<HTMLSelectElement>(selector)!;
    select.value = [...select.options].find((o) => o.value === value)!.value;
    select.dispatchEvent(new Event('change'));
    await flush();
  };
  await flush();
  return { el, http, flush, list, pick, router };
}

describe('questions to handle', () => {
  it('lists the open questions with their reasons', async () => {
    const t = await setup(QuestionsComponent);
    const req = t.list();
    expect(req.request.params.get('handled')).toBe('false');
    expect(req.request.params.has('reason')).toBe(false);
    req.flush(page([GAP]));
    await t.flush();
    const card = t.el.querySelector('.gap')!;
    expect(card.textContent).toContain('Who splashes?');
    expect(card.textContent).toContain('ann@x.be');
    expect(card.textContent).toContain('Wrong');
    expect(card.textContent).toContain('Non couverte');
    expect(card.textContent).toContain('Signalée');
    expect(card.textContent).toContain(formatLocalDate(GAP.created_at, 'fr'));
  });

  it('shows the articles an answer cited without reading them', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([{ ...GAP, reasons: ['citation_unread'], comment: null, unread_citations: ['21.3', 'Annex 3'] }]));
    await t.flush();
    const card = t.el.querySelector('.gap')!;
    expect(card.textContent).toContain('Article non lu');
    expect(card.querySelector('.unread-citations')!.textContent).toContain('Articles cités sans avoir été lus : 21.3, Annex 3');
    expect(card.textContent).not.toContain('Signalée');
    await t.pick('.reason-filter', 'citation_unread');
    t.list().flush(page([]));
  });

  it('presets the reason from the URL (?reason=), « Signalements » landing here', async () => {
    const t = await setup(QuestionsComponent, '/questions?reason=feedback');
    const req = t.list();
    expect([req.request.params.get('reason'), req.request.params.get('handled')]).toEqual(['feedback', 'false']);
    req.flush(page([GAP]));
    await t.flush();
    expect(t.el.querySelector<HTMLSelectElement>('.reason-filter')!.value).toBe('feedback');
  });

  it('ignores an unknown reason in the URL', async () => {
    const t = await setup(QuestionsComponent, '/questions?reason=nope');
    expect(t.list().request.params.has('reason')).toBe(false);
  });

  it('filters on the reason, the state and the period', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP]));
    await t.pick('.reason-filter', 'feedback');
    let req = t.list();
    expect(req.request.params.get('reason')).toBe('feedback');
    req.flush(page([]));
    await t.pick('.handled-filter', '');
    req = t.list();
    expect(req.request.params.has('handled')).toBe(false);
    req.flush(page([]));
    await t.pick('.period-filter', '30');
    req = t.list();
    expect(req.request.params.get('days')).toBe('30');
    expect(req.request.params.get('reason')).toBe('feedback');
    req.flush(page([]));
    await t.flush();
    expect(t.el.textContent).toContain('Aucune question à traiter');
  });

  it('marks a question handled with the toggle', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP]));
    await t.flush();
    t.el.querySelector<HTMLInputElement>('.handled input')!.click();
    await t.flush();
    const req = t.http.expectOne(`${ADMIN}questions/8/`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ handled: true });
    req.flush({ ...GAP, handled: true });
    await t.flush();
    expect(t.el.querySelector('.card--done')).not.toBeNull();
    // The tab's badge is counted again.
    t.http.expectOne((r) => r.url === `${ADMIN}questions/` && r.params.get('page_size') === '1').flush({ ...page([]), count: 2 });
    expect(TestBed.inject(QuestionCountsService).open()).toBe(2);
    // Reopened: counted again too.
    t.el.querySelector<HTMLInputElement>('.handled input')!.click();
    await t.flush();
    const reopened = t.http.expectOne(`${ADMIN}questions/8/`);
    expect(reopened.request.body).toEqual({ handled: false });
    reopened.flush(GAP);
    t.http.expectOne((r) => r.url === `${ADMIN}questions/` && r.params.get('page_size') === '1').flush({ ...page([]), count: 3 });
    expect(TestBed.inject(QuestionCountsService).open()).toBe(3);
  });

  it("edits a report's comment in a dialog, or cancels", async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP]));
    await t.flush();
    const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
    // Cancelled: nothing sent.
    t.el.querySelector<HTMLElement>('.edit-comment button')!.click();
    await t.flush();
    expect($<HTMLTextAreaElement>('#gap-comment')!.value).toBe('Wrong');
    $<HTMLElement>('form.comment-form .cancel button')!.click();
    await t.flush();
    expect($('form.comment-form')).toBeNull();
    t.http.expectNone(`${ADMIN}questions/8/`);
    // Saved: the comment replaced, the state untouched.
    t.el.querySelector<HTMLElement>('.edit-comment button')!.click();
    await t.flush();
    const area = $<HTMLTextAreaElement>('#gap-comment')!;
    area.value = ' Penalty case missing. ';
    area.dispatchEvent(new Event('input'));
    $('form.comment-form')!.dispatchEvent(new Event('submit'));
    const req = t.http.expectOne(`${ADMIN}questions/8/`);
    expect([req.request.method, req.request.body]).toEqual(['PATCH', { comment: 'Penalty case missing.' }]);
    req.flush({ ...GAP, comment: 'Penalty case missing.' });
    await t.flush();
    expect($('form.comment-form')).toBeNull();
    expect(t.el.querySelector('.report-comment')!.textContent).toContain('Penalty case missing.');
  });

  it('keeps the dialog open on a refused comment', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP]));
    await t.flush();
    t.el.querySelector<HTMLElement>('.edit-comment button')!.click();
    await t.flush();
    document.querySelector('form.comment-form')!.dispatchEvent(new Event('submit'));
    t.http.expectOne(`${ADMIN}questions/8/`).flush({ code: 'not_reported', detail: 'x' }, { status: 400, statusText: 'x' });
    await t.flush();
    expect(document.querySelector('form.comment-form [role=alert]')!.textContent).toContain('signalée');
  });

  it('explains what to do with a report, and edits only a reported answer', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP, { ...GAP, id: 9, reasons: ['not_covered'], comment: null }]));
    await t.flush();
    const [reported, gap] = [...t.el.querySelectorAll('.gap')];
    const help = reported.querySelector('.report-help')!;
    expect(help.getAttribute('aria-label')).toContain('Traité');
    expect(reported.querySelector('.edit-comment')).not.toBeNull();
    expect(gap.querySelector('.report-help')).toBeNull();
    expect(gap.querySelector('.edit-comment')).toBeNull();
  });

  it('lets a report without a comment get one', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([{ ...GAP, comment: '' }]));
    await t.flush();
    expect(t.el.querySelector('.report-comment')!.textContent).toContain('Aucun commentaire');
    expect(t.el.querySelector('.edit-comment')).not.toBeNull();
  });

  it('opens the interpretation form from a question', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP]));
    await t.flush();
    const navigate = vi.spyOn(t.router, 'navigate').mockResolvedValue(true);
    t.el.querySelector('.interpret button')!.dispatchEvent(new MouseEvent('click'));
    expect(navigate).toHaveBeenCalledWith(['..', 'interpretations'], expect.objectContaining({ queryParams: { question: '8', text: 'Who splashes?' } }));
  });

  it('prefills an interpretation with the question, and handles it once saved', async () => {
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const t = await setup(InterpretationsComponent, '/interpretations?question=8&text=Who%20splashes%3F');
    expect(t.el.querySelector<HTMLInputElement>('#i-title')!.value).toBe('Who splashes?');
    expect(t.el.querySelector<HTMLTextAreaElement>('#i-text')!.value).toBe('Who splashes?');
    expect(t.el.querySelector('.from-question')).not.toBeNull();
    t.http.expectOne(`${ADMIN}interpretations/?page=1`).flush(page([]));
    t.http.expectOne(`${API}/api/v1/rules/`).flush([{ id: 1, source: 'WA', edition: '2030', language: 'en' }]);
    t.http.expectOne(`${API}/api/v1/rules/1/`).flush({ articles: [{ id: 49, number: '2', title: 'FIELD', section: '', parent: null, text: '' }] });
    await t.flush();
    t.el.querySelector('p-treeselect')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await t.flush();
    [...document.body.querySelectorAll<HTMLElement>('.p-tree-node-content')].find((e) => e.textContent!.includes('2 FIELD'))!.click();
    await t.flush();
    t.el.querySelector('form')!.dispatchEvent(new Event('submit'));
    const created = t.http.expectOne(`${ADMIN}interpretations/`);
    expect(created.request.body).toEqual({ title: 'Who splashes?', text: 'Who splashes?', origin: '', articles: [49] });
    created.flush({ id: 3 });
    await t.flush();
    const handled = t.http.expectOne(`${ADMIN}questions/8/`);
    expect(handled.request.body).toEqual({ handled: true });
    handled.flush({ ...GAP, handled: true });
    t.http.expectOne((r) => r.url === `${ADMIN}questions/` && r.params.get('page_size') === '1').flush({ ...page([]), count: 0 });
    t.http.expectOne(`${ADMIN}interpretations/?page=1`).flush(page([]));
    await t.flush();
    expect(t.router.url).toBe('/interpretations');
  });
});

describe('interpreting an article an answer cited', () => {
  const tree = () => {
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  };

  it('offers each cited article from a question, and only those that still exist', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP]));
    await t.flush();
    const cited = [...t.el.querySelectorAll<HTMLButtonElement>('.cited button')];
    expect(cited.map((b) => [b.textContent!.trim(), b.disabled])).toEqual([['WA 2.2', false], ['gone', true]]);
    const navigate = vi.spyOn(t.router, 'navigate').mockResolvedValue(true);
    cited[0].click();
    expect(navigate).toHaveBeenCalledWith(['..', 'interpretations'], expect.objectContaining({ queryParams: { question: '8', text: 'Who splashes?', version: '1', article: '50' } }));
  });

  it('starts the interpretation on the cited article, and handles the report once saved', async () => {
    tree();
    const t = await setup(InterpretationsComponent, '/interpretations?feedback=2&text=q%3F&version=2&article=50');
    t.http.expectOne(`${ADMIN}interpretations/?page=1`).flush(page([]));
    t.http.expectOne(`${API}/api/v1/rules/`).flush([
      { id: 1, source: 'FRBN', edition: '2030', language: 'fr' },
      { id: 2, source: 'WA', edition: '2030', language: 'en' },
    ]);
    t.http.expectOne(`${API}/api/v1/rules/2/`).flush({
      articles: [
        { id: 49, number: '2', title: 'FIELD', section: '', parent: null, text: '' },
        { id: 50, number: '2.2', title: 'Size', section: '', parent: 49, text: '' },
      ],
    });
    await t.flush();
    expect(t.el.querySelector('.found')!.textContent).toContain('Size');
    t.el.querySelector('form')!.dispatchEvent(new Event('submit'));
    const created = t.http.expectOne(`${ADMIN}interpretations/`);
    expect(created.request.body).toEqual({ title: 'q?', text: 'q?', origin: '', articles: [50] });
    created.flush({ id: 3 });
    await t.flush();
    const handled = t.http.expectOne(`${ADMIN}feedback/2/`);
    expect(handled.request.body).toEqual({ handled: true });
    handled.flush({});
    t.http.expectOne((r) => r.url === `${ADMIN}questions/` && r.params.get('page_size') === '1');
  });
});

describe('an interpretation drafted by Claude', () => {
  const DRAFT = {
    id: 9, articles: [50], version: 2, version_label: 'WA 2030 (en)', title: 'Splash', text: 'Out.', origin: 'Claude', date: null,
    article_links: [{ id: 50, number: '2.2', title: 'Size' }], state: 'current', carried_to: null, translations: [], status: 'draft', author: 'claude', source_message: 8,
  };

  it('is asked from a question, with the correction', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP]));
    await t.flush();
    t.el.querySelector<HTMLElement>('.propose button')!.click();
    await t.flush();
    const area = t.el.querySelector<HTMLTextAreaElement>('textarea.correction')!;
    area.value = ' He is excluded. ';
    area.dispatchEvent(new Event('input'));
    await t.flush();
    const navigate = vi.spyOn(t.router, 'navigate').mockResolvedValue(true);
    t.el.querySelector('.draft-form')!.dispatchEvent(new Event('submit'));
    const req = t.http.expectOne(`${ADMIN}interpretations/draft/`);
    expect(req.request.body).toEqual({ correction: 'He is excluded.', question: 8 });
    req.flush(DRAFT);
    await t.flush();
    expect(navigate).toHaveBeenCalledWith(['..', 'interpretations'], expect.objectContaining({ queryParams: { draft: 9 } }));
  });

  it('opens in the form, badged, and is validated with its edits', async () => {
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const t = await setup(InterpretationsComponent, '/interpretations?draft=9');
    t.http.expectOne(`${ADMIN}interpretations/?page=1`).flush(page([DRAFT]));
    t.http.expectOne(`${API}/api/v1/rules/`).flush([{ id: 2, source: 'WA', edition: '2030', language: 'en' }]);
    t.http.expectOne(`${ADMIN}interpretations/9/`).flush(DRAFT);
    await t.flush();
    t.http.expectOne(`${API}/api/v1/rules/2/`).flush({
      articles: [
        { id: 49, number: '2', title: 'FIELD', section: '', parent: null, text: '' },
        { id: 50, number: '2.2', title: 'Size', section: '', parent: 49, text: '' },
      ],
    });
    await t.flush();
    expect(t.el.querySelector('article.card p-tag.draft')!.textContent).toContain('Brouillon (Claude)');
    expect(t.el.querySelector('form p-tag.draft')).not.toBeNull();
    expect(t.el.querySelector<HTMLInputElement>('#i-title')!.value).toBe('Splash');
    expect(t.el.querySelector('.found')!.textContent).toContain('Size');
    const title = t.el.querySelector<HTMLInputElement>('#i-title')!;
    title.value = 'Splash, excluded';
    title.dispatchEvent(new Event('input'));
    await t.flush();
    t.el.querySelector<HTMLElement>('.validate button')!.click();
    const req = t.http.expectOne(`${ADMIN}interpretations/9/validate/`);
    expect([req.request.method, req.request.body]).toEqual(['POST', { title: 'Splash, excluded', text: 'Out.', origin: 'Claude', articles: [50] }]);
    req.flush({ ...DRAFT, status: 'validated', translated_from: null });
    await t.flush();
    // Validated: the flagged questions it answers (its own among them) may be replayed.
    expect(t.el.querySelector('.bulk-card')!.textContent).toContain('Splash');
    t.http.expectOne(`${ADMIN}interpretations/9/replays/`);
  });

  it('offers, on a validated card, to replay the flagged questions it answers', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const t = await setup(InterpretationsComponent);
    t.http.expectOne(`${ADMIN}interpretations/?page=1`).flush(page([{ ...DRAFT, id: 10, status: 'validated' }, DRAFT]));
    await t.flush();
    expect(t.el.querySelectorAll('.bulk-open').length).toBe(1);
    t.el.querySelector<HTMLElement>('.bulk-open button')!.click();
    await t.flush();
    expect(scroll).toHaveBeenCalled();
    t.http.expectOne(`${ADMIN}interpretations/10/replays/`).flush({ count: 0, unit_cost: null, estimated_cost: null, questions: [] });
    await t.flush();
    expect(t.el.querySelector('.bulk-card .bulk-none')).not.toBeNull();
    t.el.querySelector<HTMLElement>('.bulk-close button')!.click();
    await t.flush();
    expect(t.el.querySelector('.bulk-card')).toBeNull();
  });

  it('is listed with the drafts filter', async () => {
    const t = await setup(InterpretationsComponent);
    t.http.expectOne(`${ADMIN}interpretations/?page=1`).flush(page([]));
    await t.flush();
    await t.pick('.state-filter', 'draft');
    const req = t.http.expectOne((r) => r.url === `${ADMIN}interpretations/`);
    expect([req.request.params.get('status'), req.request.params.get('state')]).toEqual(['draft', null]);
  });
});

describe('replaying a question', () => {
  const REPLAYED = {
    question: 'Who splashes?',
    previous_text: 'Not covered [1].',
    previous_citations: [{ position: 1, label: 'WA 2.2', article: 50, version: 1 }],
    text: 'He is **excluded** [1].',
    covered: true,
    citations: [{ position: 1, label: 'WA 2.1', article: 49, version: 1 }],
    expected: { wa: ['2.1'], frbn: ['2.1', '2.3'] },
  };

  it('asks it again, shows both answers, and adds it to the test set', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([GAP]));
    await t.flush();
    t.el.querySelector<HTMLElement>('.replay button')!.click();
    await t.flush();
    const req = t.http.expectOne(`${ADMIN}replay/`);
    expect(req.request.body).toEqual({ question: 8 });
    req.flush(REPLAYED);
    await t.flush();
    expect(t.el.querySelector('.side.old .text')!.textContent).toBe('Not covered.');
    expect(t.el.querySelector('.side.new')!.textContent).toContain('WA 2.1');
    const expected = t.el.querySelector<HTMLInputElement>('input.expected')!;
    expect(expected.value).toBe('wa: 2.1; frbn: 2.1, 2.3');
    expected.value = 'wa: 2.1, 2.4';
    expected.dispatchEvent(new Event('input'));
    await t.pick('select.language', 'en');
    t.el.querySelector('.eval-form')!.dispatchEvent(new Event('submit'));
    const add = t.http.expectOne(`${ADMIN}eval-cases/`);
    expect(add.request.body).toEqual({ question: 'Who splashes?', language: 'en', articles: { wa: ['2.1', '2.4'] }, message: 8 });
    add.flush({ id: 1 });
    await t.flush();
    expect(t.el.querySelector('.added')).not.toBeNull();
  });

  it('replays at once when opened from a validated interpretation', async () => {
    const t = await setup(QuestionsComponent, '/questions?replay=8');
    t.list().flush(page([]));
    await t.flush();
    expect(t.http.expectOne(`${ADMIN}replay/`).request.body).toEqual({ question: 8 });
  });
});

describe('expected articles of a test case', () => {
  it('reads and writes « source: numbers; … »', () => {
    expect(formatExpected({ frbn: ['5.2', '5.3'], '*': ['1.1'] })).toBe('frbn: 5.2, 5.3; 1.1');
    expect(parseExpected(' frbn: 5.2, 5.3 ; world-aquatics: 5.2; 5.2 5.4')).toEqual({ frbn: ['5.2', '5.3'], 'world-aquatics': ['5.2'], '*': ['5.2', '5.4'] });
    expect(parseExpected('')).toEqual({});
    expect(parseExpected('frbn:')).toBeNull();
    expect(parseExpected(': 5.2')).toBeNull();
  });
});

describe('answers in the administration', () => {
  it('show their bold and their lines as the chat does, without the [n] markers nor raw HTML', async () => {
    const t = await setup(QuestionsComponent);
    t.list().flush(page([{ ...GAP, answer: 'He is **excluded** [1].\n- for 20 s [2]\n- <b>not</b> sent off' }]));
    await t.flush();
    const answer = t.el.querySelector('app-answer-text.answer')!;
    expect(answer.querySelector('strong')!.textContent).toBe('excluded');
    expect(answer.textContent).toBe('He is excluded.\n- for 20 s\n- <b>not</b> sent off');
    expect(answer.querySelector('b')).toBeNull();
    expect(answer.textContent).not.toContain('**');
  });
});
