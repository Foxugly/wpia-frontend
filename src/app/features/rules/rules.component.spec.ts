import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { featureTestProviders } from '../../../testing/feature-test.testing';
import { AuthService } from '../../core/auth/auth.service';
import { ArticleComponent } from './article.component';
import { RulesComponent, bySection } from './rules.component';

const V = { id: 1, source: 'WA', edition: '2030', language: 'en', valid_from: null, valid_to: null, active: true };
const article = (id: number, section: string, number: string) => ({ id, number, title: `T${id}`, section, parent: null, text: `Text ${id}` });

async function setup(url: string) {
  localStorage.setItem('lang', 'fr');
  const routes = [
    { path: 'rules', component: RulesComponent },
    { path: 'rules/article/:id', component: ArticleComponent },
  ];
  TestBed.configureTestingModule({
    providers: [...featureTestProviders(routes), provideRouter(routes, withComponentInputBinding())],
  });
  const harness = await RouterTestingHarness.create(url);
  const flush = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  return { el: harness.fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController), flush };
}

it('groups articles by chapter, then by appendix', () => {
  const child = { ...article(2, 'A', '1.1'), parent: 1 };
  const list = [article(1, 'A', '1'), child, article(3, 'A', 'FRBN 1'), article(4, 'A', '2'), article(5, 'B', 'Annexe 1')];
  expect(bySection(list).map((g) => [g.title, g.articles.length])).toEqual([
    ['1. T1', 3],
    ['2. T4', 1],
    ['B', 1],
  ]);
});

describe('rules', () => {
  it('shows the version in the language of the user and opens a section on demand', async () => {
    const { el, http, flush } = await setup('/rules');
    http.expectOne((r) => r.url.endsWith('/rules/')).flush([{ ...V, id: 9 }, { ...V, language: 'fr' }]);
    await flush();
    http.expectOne((r) => r.url.endsWith('/rules/1/')).flush({ ...V, articles: [article(1, 'A', '1'), article(2, 'B', '2')] });
    await flush();
    expect(el.querySelectorAll('.section').length).toBe(2);
    expect(el.textContent).not.toContain('Text 1');
    el.querySelector<HTMLButtonElement>('.section__head')!.click();
    await flush();
    expect(el.textContent).toContain('Text 1');
    expect(el.textContent).not.toContain('Text 2');
  });

  it('comes back to the article read, its chapter open', async () => {
    const { el, http, flush } = await setup('/rules');
    const list = () => http.expectOne((r) => r.url.endsWith('/rules/')).flush([V]);
    const read = () => http.expectOne((r) => r.url.endsWith('/rules/1/')).flush({ ...V, articles: [article(1, 'A', '1'), article(2, 'B', '2'), article(3, 'C', '3')] });
    list();
    await flush();
    read();
    await flush();
    el.querySelector<HTMLButtonElement>('.section__head')!.click();
    await flush();
    el.querySelector<HTMLAnchorElement>('#rule-1 a')!.click();
    await flush();
    // Paged to the next rule, in another chapter.
    await TestBed.inject(Router).navigateByUrl('/rules/article/2');
    await flush();
    await TestBed.inject(Router).navigateByUrl('/rules?v=1');
    await flush();
    list();
    await flush();
    read();
    await flush();
    expect([...el.querySelectorAll('.section__head')].map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'false']);
    expect(el.querySelector('#rule-2')).not.toBeNull();
  });

  it('searches from the address', async () => {
    const { el, http, flush } = await setup('/rules?q=splash');
    const req = http.expectOne((r) => r.url.endsWith('/rules/search/'));
    expect(req.request.params.get('q')).toBe('splash');
    expect(el.querySelector('.waiting')).not.toBeNull();
    req.flush([{ version: V, article: 5, number: '2.1', title: '', text: 'Hit text' }]);
    await flush();
    expect(el.querySelector('.hit a')!.getAttribute('href')).toBe('/rules/article/5');
  });

  it('shows an article, and says when it is no longer in force', async () => {
    const { el, http, flush } = await setup('/rules/article/5');
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush({
      ...article(5, 'A', '2.1'),
      version: { ...V, active: false },
      included: false,
      children: [],
      interpretations: [{ id: 1, title: 'Case 7', text: 'Juggling', origin: '', date: null }],
      ancestors: [{ id: 2, number: '2', title: 'Teams' }],
      previous: null,
      next: null,
    });
    await flush();
    expect(el.textContent).toContain('Text 5');
    expect(el.textContent).toContain('Case 7');
    expect(el.querySelector('.old-version')).not.toBeNull();
    // An old edition cannot be read in full: its places are named, not linked.
    expect(el.querySelector('.crumbs')!.textContent).toContain('2 Teams');
    expect(el.querySelectorAll('.crumbs a').length).toBe(1);
    expect(el.querySelector('.crumbs a')!.getAttribute('href')).toBe('/rules');
    expect(el.querySelector('.pager')).toBeNull();
  });
});

describe('article navigation', () => {
  const placed = {
    ...article(5, 'A', '2.2.3'),
    title: 'Other rule',
    version: V,
    included: false,
    interpretations: [],
    children: [],
    ancestors: [
      { id: 2, number: '2', title: 'Teams' },
      { id: 3, number: '2.2', title: 'Start list' },
    ],
    previous: { id: 4, number: '2.2.2', title: '' },
    next: { id: 6, number: '2.3', title: 'Caps' },
  };

  it('shows where the article is: rulebook, chapter, …, the article', async () => {
    const { el, http, flush } = await setup('/rules/article/5');
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush(placed);
    await flush();
    const crumbs = [...el.querySelectorAll('.crumbs li')];
    expect(crumbs.map((c) => c.textContent!.trim())).toEqual(['Règlement', '2 Teams', '2.2 Start list', '2.2.3 Other rule']);
    const links = [...el.querySelectorAll('.crumbs a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/rules?v=1', '/rules/article/2', '/rules/article/3']);
    expect(crumbs[3].querySelector('[aria-current=page]')).not.toBeNull();
  });

  it('leads to the previous and next rules', async () => {
    const { el, http, flush } = await setup('/rules/article/5');
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush(placed);
    await flush();
    const prev = el.querySelector<HTMLAnchorElement>('.pager a[rel=prev]')!;
    const next = el.querySelector<HTMLAnchorElement>('.pager a[rel=next]')!;
    expect(prev.getAttribute('href')).toBe('/rules/article/4');
    expect(prev.textContent).toContain('2.2.2');
    expect(next.getAttribute('href')).toBe('/rules/article/6');
    expect(next.textContent).toContain('2.3 Caps');
  });

  it('turns the page with the arrow keys, but not while typing', async () => {
    const { el, http, flush } = await setup('/rules/article/5');
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush(placed);
    await flush();
    const router = TestBed.inject(Router);
    const input = document.createElement('input');
    el.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true }));
    await flush();
    expect(router.url).toBe('/rules/article/5');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await flush();
    expect(router.url).toBe('/rules/article/6');
    http.expectOne((r) => r.url.endsWith('/articles/6/')).flush({ ...placed, id: 6, previous: placed.previous, next: null });
    await flush();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await flush();
    expect(router.url).toBe('/rules/article/4');
  });

  it('shows only the side there is', async () => {
    const { el, http, flush } = await setup('/rules/article/5');
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush({ ...placed, previous: null });
    await flush();
    expect(el.querySelector('.pager a[rel=prev]')).toBeNull();
    expect(el.querySelector('.pager a[rel=next]')).not.toBeNull();
  });
});

describe('sub-articles', () => {
  const rule = {
    ...article(5, 'A', '2.2'),
    version: V,
    interpretations: [],
    included: false,
    ancestors: [],
    previous: null,
    next: null,
    children: [
      { id: 6, number: '2.2.1', title: '', included: true, text: 'Twelve players.' },
      { id: 7, number: '2.2.2', title: 'Caps', included: false, text: 'White caps.' },
    ],
  };
  const asAdmin = (is_superuser: boolean) =>
    (TestBed.inject(AuthService) as unknown as { startSession(r: unknown): void }).startSession({ access: 'a', user: { id: 1, is_superuser } });

  it('shows the included points in the rule and links the others', async () => {
    const { el, http, flush } = await setup('/rules/article/5');
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush(rule);
    await flush();
    expect(el.querySelector('.point')!.textContent).toContain('2.2.1');
    expect(el.querySelector('.point')!.textContent).toContain('Twelve players.');
    expect(el.querySelector('.sub a')!.getAttribute('href')).toBe('/rules/article/7');
    expect(el.querySelector('.split')).toBeNull();
  });

  it('lets the superadmin dissociate a point or include a sub-article', async () => {
    const { el, http, flush } = await setup('/rules/article/5');
    asAdmin(true);
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush(rule);
    await flush();
    el.querySelector<HTMLButtonElement>('.split button')!.click();
    const split = http.expectOne((r) => r.url.endsWith('/admin/articles/6/'));
    expect([split.request.method, split.request.body]).toEqual(['PATCH', { included: false }]);
    split.flush({});
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush(rule);
    await flush();
    el.querySelector<HTMLButtonElement>('.include button')!.click();
    const include = http.expectOne((r) => r.url.endsWith('/admin/articles/7/'));
    expect(include.request.body).toEqual({ included: true });
  });
});

describe('a cited passage', () => {
  const rule = {
    ...article(5, 'A', '2.2'),
    version: V,
    interpretations: [{ id: 8, title: 'Case 7', text: 'Juggling', origin: '', date: null }],
    included: false,
    children: [{ id: 6, number: '2.2.1', title: '', included: true, text: 'Twelve players.' }],
  };

  async function open(url: string) {
    const { el, http, flush } = await setup(url);
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush(rule);
    await flush();
    await new Promise((resolve) => setTimeout(resolve));
    return el;
  }

  it('is highlighted, focused and labelled when it is the article', async () => {
    const el = await open('/rules/article/5?hl=5');
    const cited = el.querySelectorAll('.cited');
    expect(cited.length).toBe(1);
    expect(cited[0].classList).toContain('rule');
    expect(cited[0].textContent).toContain('Twelve players.'); // its included points with it
    expect(cited[0].textContent).toContain('Passage cité');
    expect(document.activeElement).toBe(cited[0]);
  });

  it('is only the point when a point included in the rule was cited', async () => {
    const el = await open('/rules/article/5?hl=6');
    const cited = el.querySelectorAll('.cited');
    expect(cited.length).toBe(1);
    expect(cited[0].classList).toContain('point');
  });

  it('is the interpretation when an interpretation was cited', async () => {
    const el = await open('/rules/article/5?hli=8');
    const cited = el.querySelectorAll('.cited');
    expect(cited.length).toBe(1);
    expect(cited[0].textContent).toContain('Juggling');
  });

  it('is nothing without a citation', async () => {
    const el = await open('/rules/article/5');
    expect(el.querySelector('.cited')).toBeNull();
  });
});
