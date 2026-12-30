import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';
import { SkeletonModule } from '@openng/optimus-ui/skeleton';
import { Subscription } from 'rxjs';

import { Article, Hit, RuleVersion, RulesService } from '../../api';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { apiErrorKey } from '../../shared/errors/api-errors';
import { Piece, highlight } from './highlight';
import { ReadingPlace } from './reading-place';

export interface Section {
  title: string;
  articles: Article[];
}

/** The chapters, in the order of the rulebook: a top-level article (« 3 ») or a new section (an appendix) starts one. */
export function bySection(articles: readonly Article[]): Section[] {
  const out: Section[] = [];
  let section: string | undefined;
  for (const a of articles) {
    const chapter = a.parent === null && /^[0-9]+$/.test(a.number);
    if (chapter || a.section !== section) out.push({ title: chapter ? `${a.number}. ${a.title}` : a.section, articles: [] });
    section = a.section;
    out[out.length - 1].articles.push(a);
  }
  return out;
}

/** `/rules?v=<version>&q=<search>`: read the rules in force, or search them. */
@Component({
  selector: 'app-rules',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet, RouterLink, TranslocoPipe, ButtonModule, InputTextModule, MessageModule, SkeletonModule, EmptyStateComponent, PageHeaderComponent],
  template: `
    <app-page-header [title]="'chrome.nav.rules' | transloco" icon="pi-book" />
    <form class="rules-search" role="search" (ngSubmit)="search()">
      <input pInputText name="q" type="search" maxlength="1000" [(ngModel)]="query" [placeholder]="'rules.search' | transloco" [attr.aria-label]="'rules.search' | transloco" />
      <p-button type="submit" icon="pi pi-search" [ariaLabel]="'rules.search' | transloco" />
    </form>
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }

    @if (q()) {
      <p><a routerLink="/rules">{{ 'rules.back' | transloco }}</a></p>
      @if (hits(); as list) {
        @for (h of list; track $index) {
          <article class="hit">
            <a [routerLink]="['/rules/article', h.article]">{{ h.version.source }} {{ h.version.edition }} · {{ h.number }} <ng-container *ngTemplateOutlet="marked; context: { $implicit: h.title }" /></a>
            <p><ng-container *ngTemplateOutlet="marked; context: { $implicit: h.text }" /></p>
          </article>
        } @empty {
          <app-empty-state icon="pi-search" tone="gray" [title]="'rules.no_hit' | transloco" />
        }
      } @else if (!errorKey()) {
        <ng-container *ngTemplateOutlet="waiting" />
      }
    } @else {
      <nav class="versions" [attr.aria-label]="'rules.versions' | transloco">
        @for (ver of versions(); track ver.id) {
          <a routerLink="/rules" [queryParams]="{ v: ver.id }" [class.active]="ver.id === shown()">{{ ver.source }} {{ ver.edition }} ({{ ver.language }})</a>
        }
      </nav>
      @if (loaded() && !versions().length) {
        <app-empty-state icon="pi-book" tone="gray" [title]="'rules.none' | transloco" />
      }
      @if (!sections().length && !errorKey() && (!loaded() || versions().length)) { <ng-container *ngTemplateOutlet="waiting" /> }
      @for (s of sections(); track $index; let i = $index) {
        <section class="section">
          <h2>
            <button type="button" class="section__head" [attr.aria-expanded]="open().has(i)" (click)="toggle(i)">
              <i class="pi" [class.pi-chevron-right]="!open().has(i)" [class.pi-chevron-down]="open().has(i)" aria-hidden="true"></i>
              {{ s.title || ('rules.untitled' | transloco) }}
            </button>
          </h2>
          @if (open().has(i)) {
            @for (a of s.articles; track a.id) {
              <div class="rule" [id]="'rule-' + a.id">
                <a [routerLink]="['/rules/article', a.id]" (click)="place.leaveFor(a.id)">{{ a.number }}</a>
                <div>
                  @if (a.title) { <strong>{{ a.title }}</strong> }
                  <p>{{ a.text }}</p>
                </div>
              </div>
            }
          }
        </section>
      }
    }

    <ng-template #marked let-text>@for (p of pieces(text); track $index) {@if (p.hit) {<mark>{{ p.text }}</mark>} @else {{{ p.text }}}}</ng-template>
    <ng-template #waiting>
      <div class="waiting" role="status" [attr.aria-label]="'common.loading' | transloco">
        @for (i of [1, 2, 3, 4]; track i) { <p-skeleton height="3rem" /> }
      </div>
    </ng-template>
  `,
  styles: `
    .rules-search { display: flex; gap: .5rem; margin-bottom: 1rem; }
    .rules-search input { flex: 1; min-width: 0; }
    .versions { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: 1rem; }
    .versions a { padding: .35rem .75rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--ink-soft); }
    .versions a.active { border-color: var(--accent); color: var(--accent-strong); font-weight: 600; }
    .section { margin-bottom: .5rem; padding: 0 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
    .section h2 { margin: 0; font-size: 1rem; }
    .section__head { width: 100%; padding: .75rem 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
    .rule { display: grid; grid-template-columns: 5rem minmax(0, 1fr); gap: .75rem; padding: .5rem 0; border-top: 1px solid var(--border); }
    .rule p, .hit p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    .rule { scroll-margin-top: 6rem; }
    .waiting { display: grid; gap: .5rem; }
    mark { padding: 0 .1em; border-radius: 3px; background: var(--accent-soft); color: var(--accent-strong); font-weight: 600; }
    .hit { margin-bottom: .5rem; padding: .75rem 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
    /* A phone: the number goes above its text, which keeps the whole width. */
    @media (max-width: 640px) {
      .section { padding: 0 .75rem; }
      .rule { grid-template-columns: minmax(0, 1fr); gap: .15rem; }
      .rule > a { font-size: .85rem; font-weight: 600; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RulesComponent {
  private readonly api = inject(RulesService);
  private readonly router = inject(Router);
  protected readonly place = inject(ReadingPlace);
  private readonly lang: string = inject(TranslocoService).getActiveLang();

  readonly v = input<string>();
  readonly q = input<string>();

  protected readonly query = signal('');
  protected readonly versions = signal<RuleVersion[]>([]);
  protected readonly loaded = signal(false);
  protected readonly sections = signal<Section[]>([]);
  protected readonly hits = signal<Hit[] | null>(null);
  protected readonly open = signal<ReadonlySet<number>>(new Set());
  protected readonly errorKey = signal<string | null>(null);
  protected readonly shown = computed(
    () => Number(this.v()) || (this.versions().find((v) => v.language === this.lang) ?? this.versions()[0])?.id || null,
  );

  private articles?: Subscription;
  private searching?: Subscription;

  constructor() {
    const fail = (err: unknown): void => this.errorKey.set(apiErrorKey(err));
    this.api.rulesList().subscribe({
      next: (list) => {
        this.versions.set(list);
        this.loaded.set(true);
      },
      error: fail,
    });
    effect(() => {
      const id = this.shown();
      if (id === null) return;
      untracked(() => {
        this.articles?.unsubscribe();
        this.sections.set([]);
        this.open.set(this.place.open(id));
        this.articles = this.api.rulesRetrieve({ id }).subscribe({
          next: (version) => {
            this.sections.set(bySection(version.articles));
            this.comeBack();
          },
          error: fail,
        });
      });
    });
    effect(() => {
      const q = this.q()?.trim() ?? '';
      untracked(() => {
        this.query.set(q);
        this.hits.set(null);
        this.errorKey.set(null);
        this.searching?.unsubscribe();
        if (q) this.searching = this.api.rulesSearch({ q }).subscribe({ next: (hits) => this.hits.set(hits), error: fail });
      });
    });
  }

  protected search(): void {
    const q = this.query().trim();
    void this.router.navigate(['/rules'], { queryParams: q ? { q } : {} });
  }

  protected pieces(text: string): Piece[] {
    return highlight(text, this.q() ?? '');
  }

  /** Back from an article: its chapter is open, and it is on the screen. */
  private comeBack(): void {
    const article = this.place.back();
    if (article === null) return;
    const chapter = this.sections().findIndex((s) => s.articles.some((a) => a.id === article));
    if (chapter < 0) return;
    if (!this.open().has(chapter)) this.toggle(chapter);
    setTimeout(() => document.getElementById(`rule-${article}`)?.scrollIntoView?.({ block: 'start' }));
  }

  protected toggle(index: number): void {
    this.open.update((set) => {
      const next = new Set(set);
      if (!next.delete(index)) next.add(index);
      return next;
    });
    const version = this.shown();
    if (version !== null) this.place.remember(version, this.open());
  }
}
