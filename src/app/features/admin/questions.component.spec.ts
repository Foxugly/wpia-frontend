import { HttpTestingController } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { InterpretationsComponent } from './interpretations.component';
import { QuestionsComponent } from './questions.component';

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
  handled: false,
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
    expect(created.request.body).toEqual({ title: 'Who splashes?', text: 'Who splashes?', origin: '', article: 49 });
    created.flush({ id: 3 });
    await t.flush();
    const handled = t.http.expectOne(`${ADMIN}questions/8/`);
    expect(handled.request.body).toEqual({ handled: true });
    handled.flush({ ...GAP, handled: true });
    t.http.expectOne(`${ADMIN}interpretations/?page=1`).flush(page([]));
    await t.flush();
    expect(t.router.url).toBe('/interpretations');
  });
});
