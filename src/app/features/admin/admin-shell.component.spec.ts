import { Component } from '@angular/core';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { featureTestProviders } from '../../../testing/feature-test.testing';
import { ADMIN_PAGES, AdminShellComponent, FEEDBACK_REDIRECT, adminPageOf } from './admin-shell.component';

@Component({ selector: 'app-page-stub', standalone: true, template: '<p class="stub">page</p>' })
class PageStub {}

const routes = [
  {
    path: 'fr/admin',
    component: AdminShellComponent,
    children: [
      { path: '', pathMatch: 'full' as const, redirectTo: 'versions' },
      FEEDBACK_REDIRECT,
      ...ADMIN_PAGES.map((path) => ({ path, component: PageStub })),
    ],
  },
];

async function open(url: string) {
  localStorage.setItem('lang', 'fr');
  TestBed.configureTestingModule({ providers: featureTestProviders(routes) });
  const harness = await RouterTestingHarness.create(url);
  const el = harness.routeNativeElement!;
  const tab = (page: string) => el.querySelector<HTMLElement>(`p-tab[data-page=${page}]`)!;
  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  return { harness, el, tab, settle, router: TestBed.inject(Router) };
}

describe('admin shell', () => {
  it('reads the page out of the URL', () => {
    expect(adminPageOf('/fr/admin/users?q=x')).toBe('users');
    expect(adminPageOf('/admin/plans#top')).toBe('plans');
    expect(adminPageOf('/fr/admin')).toBeUndefined();
    expect(adminPageOf('/fr/rules')).toBeUndefined();
  });

  it('shows one tab per page, the route one selected', async () => {
    const t = await open('/fr/admin/users');
    expect(t.el.querySelectorAll('p-tab').length).toBe(ADMIN_PAGES.length);
    expect(t.el.querySelector('[role=tablist]')).not.toBeNull();
    expect(t.tab('users').getAttribute('aria-selected')).toBe('true');
    expect(t.tab('versions').getAttribute('aria-selected')).toBe('false');
    expect(t.tab('plans').textContent).toContain('Formules');
    expect(t.el.querySelector('.stub')).not.toBeNull();
  });

  it('opens the page of the tab chosen', async () => {
    const t = await open('/fr/admin');
    expect(t.router.url).toBe('/fr/admin/versions');
    expect(t.tab('versions').getAttribute('aria-selected')).toBe('true');
    t.tab('plans').click();
    await t.settle();
    expect(t.router.url).toBe('/fr/admin/plans');
    expect(t.tab('plans').getAttribute('aria-selected')).toBe('true');
  });

  it('has no « Signalements » tab: its old URL opens the reported questions', async () => {
    expect(ADMIN_PAGES as readonly string[]).not.toContain('feedback');
    const t = await open('/fr/admin/feedback');
    expect(t.router.url).toBe('/fr/admin/questions?reason=feedback');
    expect(t.tab('questions').getAttribute('aria-selected')).toBe('true');
  });

  it('follows a navigation made elsewhere', async () => {
    const t = await open('/fr/admin/versions');
    await t.harness.navigateByUrl('/fr/admin/costs');
    expect(t.tab('costs').getAttribute('aria-selected')).toBe('true');
  });

  it('counts the interpretations to carry over and the drafts on their tab', async () => {
    const t = await open('/fr/admin/versions');
    expect(t.el.querySelector('.tab-count')).toBeNull();
    TestBed.inject(HttpTestingController)
      .expectOne((r) => r.url.endsWith('/admin/interpretations/summary/'))
      .flush({ to_carry: 3, drafts: 1, translations_stale: 0 });
    await t.settle();
    expect(t.tab('interpretations').querySelector('.tab-count')!.textContent!.trim()).toBe('4');
    expect(t.tab('versions').querySelector('.tab-count')).toBeNull();
  });

  it('counts the open questions on their tab', async () => {
    const t = await open('/fr/admin/versions');
    const http = TestBed.inject(HttpTestingController);
    http.expectOne((r) => r.url.endsWith('/admin/interpretations/summary/')).flush({ to_carry: 0, drafts: 0, translations_stale: 0 });
    // One row is enough: only the count is read.
    const req = http.expectOne((r) => r.url.endsWith('/admin/questions/'));
    expect([req.request.params.get('handled'), req.request.params.get('page_size')]).toEqual(['false', '1']);
    req.flush({ count: 5, next: null, previous: null, results: [] });
    await t.settle();
    expect(t.tab('questions').querySelector('.tab-count')!.textContent!.trim()).toBe('5');
    expect(t.tab('interpretations').querySelector('.tab-count')).toBeNull();
  });
});
