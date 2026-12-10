import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { BulkReplayComponent } from './bulk-replay.component';

const ADMIN = `${API}/api/v1/admin/`;
const question = (id: number, drafted_from = false) => ({
  id,
  created_at: '2030-01-01T10:00:00Z',
  question_id: id - 1,
  email: 'ann@x.be',
  question: `Question ${id}?`,
  answer: `Old ${id}.`,
  reasons: ['feedback'],
  comment: 'Wrong',
  handled: drafted_from,
  citations: [],
  drafted_from,
});
const RELATED = { count: 3, unit_cost: '0.05', estimated_cost: '0.15', questions: [question(8, true), question(6), question(4)] };
const replayed = (id: number) => ({
  question: `Question ${id}?`,
  previous_text: `Old ${id}.`,
  previous_citations: [],
  text: `New ${id}.`,
  covered: true,
  citations: [],
  expected: {},
});

async function setup(related: object = RELATED) {
  localStorage.setItem('lang', 'fr');
  TestBed.configureTestingModule({ providers: featureTestProviders([{ path: '**', children: [] }]) });
  await TestBed.inject(Router).navigateByUrl('/');
  const fixture = TestBed.createComponent(BulkReplayComponent);
  fixture.componentRef.setInput('interpretation', 5);
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const flush = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await flush();
  http.expectOne(`${ADMIN}interpretations/5/replays/`).flush(related);
  await flush();
  const click = async (selector: string) => {
    el.querySelector<HTMLElement>(`${selector} button`)!.click();
    await flush();
  };
  const replay = () => http.expectOne(`${ADMIN}replay/`);
  return { el, http, flush, click, replay };
}

describe('replaying the flagged questions of an interpretation', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('shows how many and what it costs, and asks before running', async () => {
    const t = await setup();
    expect(t.el.querySelector('.bulk-start')!.textContent).toContain('(3)');
    await t.click('.bulk-start');
    const confirm = t.el.querySelector('.bulk-confirm')!;
    expect(confirm.textContent).toContain('3');
    expect(confirm.textContent).toContain('$0.15');
    // Nothing asked yet.
    t.http.expectNone(`${ADMIN}replay/`);
    await t.click('.bulk-cancel');
    expect(t.el.querySelector('.bulk-confirm')).toBeNull();
  });

  it('replays them one after the other, with the progress, then shows each result', async () => {
    const t = await setup();
    await t.click('.bulk-start');
    await t.click('.bulk-go');
    let req = t.replay();
    expect(req.request.body).toEqual({ question: 8 });
    expect(t.el.querySelector('.bulk-progress')!.textContent).toContain('0 / 3');
    req.flush(replayed(8));
    await t.flush();
    expect(t.el.querySelector('.bulk-progress')!.textContent).toContain('1 / 3');
    req = t.replay();
    expect(req.request.body).toEqual({ question: 6 });
    req.flush(replayed(6));
    await t.flush();
    req = t.replay();
    expect(req.request.body).toEqual({ question: 4 });
    req.flush(replayed(4));
    await t.flush();
    expect(t.el.querySelector('.bulk-progress')!.textContent).toContain('3 / 3');
    expect(t.el.querySelector('.bulk-stop')).toBeNull();
    const rows = t.el.querySelectorAll('.bulk-row');
    expect(rows.length).toBe(3);
    // The same old / new view as a single replay, never asked again.
    expect(rows[1].querySelector('.side.old .text')!.textContent).toBe('Old 6.');
    expect(rows[1].querySelector('.side.new .text')!.textContent).toBe('New 6.');
    expect(rows[0].querySelector('.drafted-from')).not.toBeNull();
  });

  it('stops after the running replay, and can go on with the rest', async () => {
    const t = await setup();
    await t.click('.bulk-start');
    await t.click('.bulk-go');
    const first = t.replay();
    await t.click('.bulk-stop');
    first.flush(replayed(8));
    await t.flush();
    t.http.expectNone(`${ADMIN}replay/`);
    expect(t.el.querySelectorAll('.bulk-row').length).toBe(1);
    expect(t.el.querySelector('.bulk-progress')!.textContent).toContain('1 / 3');
    // The rest: 2 left, at their cost.
    expect(t.el.querySelector('.bulk-start')!.textContent).toContain('(2)');
    await t.click('.bulk-start');
    expect(t.el.querySelector('.bulk-confirm')!.textContent).toContain('$0.10');
    await t.click('.bulk-go');
    expect(t.replay().request.body).toEqual({ question: 6 });
  });

  it('stops at an error, which is shown on its question', async () => {
    const t = await setup();
    await t.click('.bulk-start');
    await t.click('.bulk-go');
    t.replay().flush({ code: 'ai_unavailable' }, { status: 502, statusText: 'x' });
    await t.flush();
    t.http.expectNone(`${ADMIN}replay/`);
    const row = t.el.querySelector('.bulk-row')!;
    expect(row.querySelector('[role=alert]')).not.toBeNull();
    expect(t.el.querySelector('.bulk-start')!.textContent).toContain('(3)');
  });

  it('marks a replayed question handled', async () => {
    const t = await setup({ ...RELATED, count: 1, questions: [question(6)] });
    await t.click('.bulk-start');
    await t.click('.bulk-go');
    t.replay().flush(replayed(6));
    await t.flush();
    t.el.querySelector<HTMLElement>('.bulk-row .handled input')!.click();
    await t.flush();
    const req = t.http.expectOne(`${ADMIN}questions/6/`);
    expect([req.request.method, req.request.body]).toEqual(['PATCH', { handled: true }]);
    req.flush({ ...question(6), handled: true });
  });

  it('says when there is nothing to replay, or the cost is unknown', async () => {
    let t = await setup({ count: 0, unit_cost: null, estimated_cost: null, questions: [] });
    expect(t.el.querySelector('.bulk-none')).not.toBeNull();
    expect(t.el.querySelector('.bulk-start')).toBeNull();
    TestBed.resetTestingModule();
    t = await setup({ ...RELATED, unit_cost: null, estimated_cost: null });
    await t.click('.bulk-start');
    expect(t.el.querySelector('.bulk-confirm')!.textContent).not.toContain('$');
  });
});
