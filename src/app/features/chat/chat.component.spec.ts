import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject } from 'rxjs';

import { featureTestProviders } from '../../../testing/feature-test.testing';
import { AskEvent, AskStream } from './ask-stream';
import { ChatComponent } from './chat.component';
import { segments } from './segments';

const CITATION = { position: 1, label: 'WA 2030, 2.1', quote: 'A player who splashes', article: 5, interpretation: null, link: 5 };
const NOTE = { position: 2, label: 'WA 2030, 2.1 (Case 7)', quote: 'Case 7', article: null, interpretation: 3, link: 5 };
const ANSWER = { id: 9, role: 'assistant', text: 'Oui. [1] [2]', covered: true, created_at: '', citations: [CITATION], reported: false };
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results });

it('splits an answer on its citations only', () => {
  expect(segments('Oui. [1] [2]', [CITATION]).map((s) => [s.text, !!s.citation])).toEqual([
    ['Oui. ', false],
    ['[1]', true],
    [' ', false],
    ['[2]', false],
  ]);
});

it('shows **text** in bold, even around a citation', () => {
  expect(segments('A **b [1] c** d', [CITATION]).map((s) => [s.text, !!s.citation, !!s.strong])).toEqual([
    ['A ', false, false],
    ['b ', false, true],
    ['[1]', true, true],
    [' c', false, true],
    [' d', false, false],
  ]);
});

it('keeps an unpaired ** as written', () => {
  const shown = segments('x **y', []);
  expect(shown.map((s) => s.text).join('')).toBe('x **y');
  expect(shown.some((s) => s.strong)).toBe(false);
});

describe('ChatComponent', () => {
  let streams: Subject<AskEvent>[];
  let asked: unknown[][];

  async function setup(url = '/chat') {
    localStorage.setItem('lang', 'fr');
    streams = [];
    asked = [];
    const ask = (...args: unknown[]) => {
      asked.push(args);
      const stream = new Subject<AskEvent>();
      streams.push(stream);
      return stream;
    };
    const routes = [{ path: 'chat', component: ChatComponent }];
    TestBed.configureTestingModule({
      providers: [
        ...featureTestProviders(routes),
        provideRouter(routes, withComponentInputBinding()),
        { provide: AskStream, useValue: { ask } },
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    const http = TestBed.inject(HttpTestingController);
    const flush = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    http.expectOne((r) => r.url.endsWith('/conversations/')).flush(page([{ id: 4, title: 'Ancienne' }]));
    await flush();
    const el = harness.fixture.nativeElement as HTMLElement;
    const send = async (text: string) => {
      const box = el.querySelector<HTMLTextAreaElement>('.ask textarea')!;
      box.value = text;
      box.dispatchEvent(new Event('input'));
      el.querySelector('.ask')!.dispatchEvent(new Event('submit'));
      await flush();
    };
    return { el, http, flush, send, harness };
  }

  it('streams an answer, then shows its citations', async () => {
    const { el, http, flush, send } = await setup();
    await send('  splashes ');
    expect(asked).toEqual([['splashes', null]]);
    streams[0].next({ kind: 'start', conversation: 7 });
    streams[0].next({ kind: 'delta', text: 'Ou' });
    await flush();
    expect(el.querySelector('.msg--assistant')!.textContent).toContain('Ou');
    streams[0].next({ kind: 'done', message: ANSWER as never });
    streams[0].complete();
    await flush();
    http.expectOne((r) => r.url.endsWith('/conversations/')).flush(page([]));
    expect(TestBed.inject(Router).url).toBe('/chat?c=7');
    http.expectNone((r) => r.url.endsWith('/conversations/7/')); // already on screen
    el.querySelector<HTMLButtonElement>('.cite')!.click();
    await flush();
    expect(el.querySelector('.cite-pop')!.textContent).toContain('A player who splashes');
    expect(el.querySelector('.cite-pop a')!.getAttribute('href')).toBe('/rules/article/5?hl=5');
    await send('kicks');
    expect(asked[1]).toEqual(['kicks', 7]);
  });

  it('follows the answer only while the reader is at the bottom', async () => {
    const { el, flush, send } = await setup();
    await send('splashes');
    streams[0].next({ kind: 'delta', text: 'Ou' });
    await flush();
    expect(el.querySelector('.jump')).toBeNull();
    // The reader scrolls up: the end of the conversation is far below.
    const end = el.querySelector<HTMLElement>('.chat__main > div:last-child')!;
    end.getBoundingClientRect = () => ({ bottom: 5000 }) as DOMRect;
    window.dispatchEvent(new Event('scroll'));
    streams[0].next({ kind: 'delta', text: 'i' });
    await flush();
    const jump = el.querySelector<HTMLButtonElement>('.jump button')!;
    expect(jump).not.toBeNull();
    end.scrollIntoView = vi.fn();
    jump.click();
    await flush();
    await new Promise((r) => setTimeout(r));
    expect(end.scrollIntoView).toHaveBeenCalled();
    expect(el.querySelector('.jump')).toBeNull();
  });

  const screen = (narrow: boolean) => {
    window.matchMedia = ((query: string) => ({ matches: narrow, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  };
  afterEach(() => localStorage.removeItem('chat.history'));

  it('wide screen: the conversations are a panel on the left, hidden until the top-left button shows it', async () => {
    screen(false);
    const { el, flush } = await setup();
    const host = el.querySelector<HTMLElement>('.page-header__slot--left .history-toggle')!;
    // Hidden by default.
    expect(el.querySelector('.chat > nav.history')).toBeNull();
    expect(host.getAttribute('aria-expanded')).toBe('false');
    host.querySelector('button')!.click();
    await flush();
    // Shown before the conversation; the choice is kept for the next visit.
    expect(el.querySelector('.chat')!.firstElementChild!.matches('nav.history')).toBe(true);
    expect(host.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.querySelector('.p-drawer')).toBeNull();
    expect(localStorage.getItem('chat.history')).toBe('shown');
    host.querySelector('button')!.click();
    await flush();
    expect(el.querySelector('.chat > nav.history')).toBeNull();
    expect(localStorage.getItem('chat.history')).toBe('hidden');
  });

  it('wide screen: a panel shown last time is shown again', async () => {
    screen(false);
    localStorage.setItem('chat.history', 'shown');
    const { el } = await setup();
    expect(el.querySelector('.chat > nav.history')).not.toBeNull();
  });

  it('names the button for what it does: a new conversation', async () => {
    const { el } = await setup();
    expect(el.querySelector('.page-header__slot--right')!.textContent).toContain('Nouvelle conversation');
  });

  it('puts the conversations in a drawer on small screens', async () => {
    screen(true);
    const { el, flush } = await setup();
    // Top left of the page header, and the drawer slides in from that side.
    const host = el.querySelector<HTMLElement>('.page-header__slot--left .history-toggle')!;
    const toggle = host.querySelector<HTMLButtonElement>('button')!;
    expect(toggle).not.toBeNull();
    expect(host.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await flush();
    await flush();
    expect(document.body.querySelector('.p-drawer-left a[href="/chat?c=4"]')).not.toBeNull();
    expect(host.getAttribute('aria-expanded')).toBe('true');
  });

  it('shows the questions left today, and when they come back', async () => {
    const { el, http, flush, send } = await setup();
    const usage = (remaining: number) => ({ plan: 'Gratuit', limit: 5, used: 5 - remaining, remaining, resets_at: '2030-01-02T00:00:00+01:00' });
    http.expectOne((r) => r.url.endsWith('/usage/')).flush(usage(2));
    await flush();
    expect(el.querySelector('.quota')!.textContent).toContain('2 question(s) sur 5');
    await send('splashes');
    streams[0].next({ kind: 'done', message: ANSWER as never });
    streams[0].complete();
    await flush();
    http.expectOne((r) => r.url.endsWith('/usage/')).flush(usage(0));
    await flush();
    expect(el.querySelector('.quota.empty')!.textContent).toContain('toutes vos questions');
  });

  it('shows no counter without a limit', async () => {
    const { el, http, flush } = await setup();
    http.expectOne((r) => r.url.endsWith('/usage/')).flush({ plan: null, limit: null, used: 3, remaining: null, resets_at: '2030-01-02T00:00:00Z' });
    await flush();
    expect(el.querySelector('.quota')).toBeNull();
  });

  it('says so and gives the question back on failure', async () => {
    const { el, flush, send } = await setup();
    await send('splashes');
    streams[0].next({ kind: 'start', conversation: 7 });
    await flush();
    streams[0].next({ kind: 'error', code: 'ai_unavailable' });
    streams[0].complete();
    await flush();
    await flush();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('assistant');
    expect(el.querySelector<HTMLTextAreaElement>('.ask textarea')!.value).toBe('splashes');
    expect(el.querySelector('.msg')).toBeNull();
    // The API deleted the conversation that got no answer.
    expect(TestBed.inject(Router).url).toBe('/chat');
    await send('splashes');
    expect(asked[1]).toEqual(['splashes', null]);
  });

  it('opens an old conversation and stops the running answer', async () => {
    const { el, http, flush, send, harness } = await setup();
    await send('splashes');
    expect(streams[0].observed).toBe(true);
    await harness.navigateByUrl('/chat?c=4');
    expect(streams[0].observed).toBe(false);
    http.expectOne((r) => r.url.endsWith('/conversations/4/')).flush({ id: 4, title: 'x', messages: [ANSWER] });
    await flush();
    expect(el.querySelectorAll('.msg').length).toBe(1);
  });

  describe('a citation', () => {
    async function shown() {
      const t = await setup('/chat?c=4');
      t.http.expectOne((r) => r.url.endsWith('/conversations/4/')).flush({ id: 4, title: 'x', messages: [{ ...ANSWER, citations: [CITATION, NOTE] }] });
      await t.flush();
      const marks = t.el.querySelectorAll<HTMLButtonElement>('.cite');
      const wraps = t.el.querySelectorAll<HTMLElement>('.cite-wrap');
      return { ...t, marks, wraps };
    }
    const pointer = (type: string, pointerType: string) => {
      const event = new Event(type) as Event & { pointerType: string };
      event.pointerType = pointerType;
      return event;
    };

    it('shows its quote while the mouse is over it', async () => {
      const { el, flush, wraps } = await shown();
      wraps[0].dispatchEvent(pointer('pointerenter', 'mouse'));
      await flush();
      expect(el.querySelector('.cite-pop')!.textContent).toContain('A player who splashes');
      expect(el.querySelector('.cite-pop')!.textContent).toContain('WA 2030, 2.1');
      wraps[0].dispatchEvent(pointer('pointerleave', 'mouse'));
      await flush();
      expect(el.querySelector('.cite-pop')).toBeNull();
    });

    it('is announced and opened from the keyboard, and closed by Escape', async () => {
      const { el, flush, marks, wraps } = await shown();
      expect(marks[0].getAttribute('aria-expanded')).toBe('false');
      marks[0].dispatchEvent(new Event('focus'));
      await flush();
      const pop = el.querySelector('.cite-pop')!;
      expect(marks[0].getAttribute('aria-expanded')).toBe('true');
      expect(marks[0].getAttribute('aria-controls')).toBe(pop.id);
      expect(pop.getAttribute('role')).toBe('dialog');
      wraps[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await flush();
      expect(el.querySelector('.cite-pop')).toBeNull();
      expect(document.activeElement).toBe(marks[0]);
    });

    it('stays open after a tap, until a tap elsewhere', async () => {
      const { el, flush, marks, wraps } = await shown();
      wraps[1].dispatchEvent(pointer('pointerenter', 'touch')); // no hover on a phone
      await flush();
      expect(el.querySelector('.cite-pop')).toBeNull();
      marks[1].click();
      await flush();
      wraps[1].dispatchEvent(pointer('pointerleave', 'mouse'));
      await flush();
      expect(el.querySelector('.cite-pop')).not.toBeNull();
      el.querySelector<HTMLElement>('.disclaimer')!.click();
      await flush();
      expect(el.querySelector('.cite-pop')).toBeNull();
    });

    it('cited twice opens only the mark pointed at', async () => {
      const t = await setup('/chat?c=4');
      t.http.expectOne((r) => r.url.endsWith('/conversations/4/')).flush({ id: 4, title: 'x', messages: [{ ...ANSWER, text: 'Oui [1]. Et non [1].' }] });
      await t.flush();
      const wraps = t.el.querySelectorAll<HTMLElement>('.cite-wrap');
      expect(wraps.length).toBe(2);
      wraps[1].dispatchEvent(pointer('pointerenter', 'mouse'));
      await t.flush();
      expect(t.el.querySelectorAll('.cite-pop').length).toBe(1);
      expect(wraps[1].querySelector('.cite-pop')).not.toBeNull();
    });

    it('of an interpretation opens its article, highlighting it', async () => {
      const { el, flush, marks } = await shown();
      marks[1].click();
      await flush();
      expect(el.querySelector('.cite-pop a')!.getAttribute('href')).toBe('/rules/article/5?hli=3');
    });
  });

  it('starts a new conversation when the one in the address is gone', async () => {
    const { el, http, flush, send } = await setup('/chat?c=4');
    http.expectOne((r) => r.url.endsWith('/conversations/4/')).flush(null, { status: 404, statusText: 'x' });
    await flush();
    await flush();
    expect(TestBed.inject(Router).url).toBe('/chat');
    expect(el.querySelector('[role=alert]')).toBeNull();
    await send('splashes');
    expect(asked).toEqual([['splashes', null]]);
  });

  it('waits for the conversation before a new question', async () => {
    const { el, http, flush, send } = await setup('/chat?c=4');
    await send('splashes');
    expect(asked).toEqual([]);
    expect(el.querySelector<HTMLTextAreaElement>('.ask textarea')!.value).toBe('splashes');
    http.expectOne((r) => r.url.endsWith('/conversations/4/')).flush({ id: 4, title: 'x', messages: [ANSWER] });
    await flush();
    await send('splashes');
    expect(asked).toEqual([['splashes', 4]]);
  });

  it('asks an example of the empty page', async () => {
    const { el, flush } = await setup();
    const example = el.querySelector<HTMLButtonElement>('.example')!;
    const text = example.textContent!.trim();
    expect(text).toMatch(/ \?$/);
    example.click();
    await flush();
    expect(asked).toEqual([[text, null]]);
    expect(el.querySelector('.example')).toBeNull();
  });

  it('offers no example without a question left', async () => {
    const { el, http, flush } = await setup();
    http.expectOne((r) => r.url.endsWith('/usage/')).flush({ plan: 'Gratuit', limit: 5, used: 5, remaining: 0, resets_at: '2030-01-02T00:00:00Z' });
    await flush();
    expect(el.querySelector('.example')).toBeNull();
  });

  it('stops an answer and gives the question back', async () => {
    const { el, flush, send } = await setup();
    await send('splashes');
    streams[0].next({ kind: 'start', conversation: 7 });
    streams[0].next({ kind: 'delta', text: 'Ou' });
    await flush();
    el.querySelector<HTMLButtonElement>('.stop button')!.click();
    await flush();
    await flush();
    expect(streams[0].observed).toBe(false);
    expect(el.querySelector('.msg')).toBeNull();
    expect(el.querySelector('.stopped')).not.toBeNull();
    expect(el.querySelector<HTMLTextAreaElement>('.ask textarea')!.value).toBe('splashes');
    await send('kicks');
    expect(asked[1]).toEqual(['kicks', null]);
    expect(el.querySelector('.stopped')).toBeNull();
  });

  it('copies an answer with the articles it cites', async () => {
    const { el, http, flush } = await setup('/chat?c=4');
    http.expectOne((r) => r.url.endsWith('/conversations/4/')).flush({ id: 4, title: 'x', messages: [{ ...ANSWER, text: '**Oui**. [1]', citations: [CITATION, NOTE] }] });
    await flush();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    el.querySelector<HTMLButtonElement>('.copy button')!.click();
    vi.unstubAllGlobals();
    expect(writeText).toHaveBeenCalledWith('Oui. [1]\n\nArticles cités :\n[1] WA 2030, 2.1');
    await flush();
    expect(el.querySelector('.copy')!.textContent).toContain('Copié');
  });

  it('reports a wrong answer', async () => {
    const { el, http, flush } = await setup('/chat?c=4');
    http.expectOne((r) => r.url.endsWith('/conversations/4/')).flush({ id: 4, title: 'x', messages: [ANSWER] });
    await flush();
    el.querySelector<HTMLButtonElement>('.report button')!.click();
    await flush();
    const box = el.querySelector<HTMLTextAreaElement>('.report-form textarea')!;
    box.value = 'Faux';
    box.dispatchEvent(new Event('input'));
    el.querySelector('.report-form')!.dispatchEvent(new Event('submit'));
    const req = http.expectOne((r) => r.url.endsWith('/feedback/'));
    expect(req.request.body).toEqual({ message: 9, comment: 'Faux' });
    req.flush(null, { status: 204, statusText: 'x' });
    await flush();
    expect(el.querySelector('.reported')).not.toBeNull();
  });
});
