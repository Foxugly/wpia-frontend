import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { featureTestProviders } from '../../../testing/feature-test.testing';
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

  it('searches from the address', async () => {
    const { el, http, flush } = await setup('/rules?q=splash');
    const req = http.expectOne((r) => r.url.endsWith('/rules/search/'));
    expect(req.request.params.get('q')).toBe('splash');
    req.flush([{ version: V, article: 5, number: '2.1', title: '', text: 'Hit text' }]);
    await flush();
    expect(el.querySelector('.hit a')!.getAttribute('href')).toBe('/rules/article/5');
  });

  it('shows an article, and says when it is no longer in force', async () => {
    const { el, http, flush } = await setup('/rules/article/5');
    http.expectOne((r) => r.url.endsWith('/articles/5/')).flush({
      ...article(5, 'A', '2.1'),
      version: { ...V, active: false },
      interpretations: [{ id: 1, title: 'Case 7', text: 'Juggling', origin: '', date: null }],
    });
    await flush();
    expect(el.textContent).toContain('Text 5');
    expect(el.textContent).toContain('Case 7');
    expect(el.querySelector('.old-version')).not.toBeNull();
  });
});
