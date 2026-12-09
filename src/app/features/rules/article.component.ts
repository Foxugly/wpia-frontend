import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';
import { Subscription } from 'rxjs';

import { AdminService, ArticleDetail, ArticlesService, SubArticle } from '../../api';
import { AuthService } from '../../core/auth/auth.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { apiErrorKey } from '../../shared/errors/api-errors';

/** `/rules/article/:id`: one article, what a citation links to. */
@Component({
  selector: 'app-article',
  standalone: true,
  imports: [RouterLink, TranslocoPipe, ButtonModule, MessageModule, PageHeaderComponent],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    @if (article(); as a) {
      <app-page-header [title]="a.number + ' ' + a.title" icon="pi-book">
        <a slot="left" routerLink="/rules" [queryParams]="a.version.active ? { v: a.version.id } : {}">{{ 'rules.back' | transloco }}</a>
      </app-page-header>
      <div class="article">
        <p class="article__where">{{ a.version.source }} {{ a.version.edition }} · {{ a.section }}</p>
        @if (!a.version.active) { <p-message class="old-version" severity="warn" [text]="'rules.old_version' | transloco" /> }
        <div class="rule" [class.cited]="cited(a.id)">
        @if (cited(a.id)) { <p class="cited-badge">{{ 'rules.cited' | transloco }}</p> }
        <p class="article__text">{{ a.text }}</p>
        @for (c of included(); track c.id) {
          <div class="point" [class.cited]="cited(c.id)">
            @if (cited(c.id)) { <p class="cited-badge">{{ 'rules.cited' | transloco }}</p> }
            <p class="article__text"><strong>{{ c.number }}@if (c.title) { {{ c.title }}}</strong> {{ c.text }}</p>
            @if (admin()) {
              <p-button class="split" size="small" severity="secondary" [text]="true" icon="pi pi-arrow-up-right" [label]="'rules.split' | transloco" [loading]="busy() === c.id" (onClick)="setIncluded(c, false)" />
            }
          </div>
        }
        </div>
        @if (others().length) {
          <h2>{{ 'rules.sub_articles' | transloco }}</h2>
          <ul class="subs">
            @for (c of others(); track c.id) {
              <li class="sub">
                <a [routerLink]="['/rules/article', c.id]">{{ c.number }} {{ c.title || c.text.slice(0, 80) }}</a>
                @if (admin()) {
                  <p-button class="include" size="small" severity="secondary" [text]="true" icon="pi pi-arrow-down-left" [label]="'rules.include' | transloco" [loading]="busy() === c.id" (onClick)="setIncluded(c, true)" />
                }
              </li>
            }
          </ul>
        }
        @if (admin() && (included().length || others().length)) { <p class="hint">{{ 'rules.sub_articles_help' | transloco }}</p> }
        @if (a.parent; as parent) { <a [routerLink]="['/rules/article', parent]">{{ 'rules.parent' | transloco }}</a> }
        @if (a.interpretations.length) {
          <h2>{{ 'rules.interpretations' | transloco }}</h2>
          @for (i of a.interpretations; track $index) {
            <div class="interpretation" [class.cited]="i.id === hliId()">
              @if (i.id === hliId()) { <p class="cited-badge">{{ 'rules.cited' | transloco }}</p> }
              <h3>{{ i.title }}</h3>
              <p class="article__text">{{ i.text }}</p>
            </div>
          }
        }
      </div>
    }
  `,
  styles: `
    .article { padding: 1.25rem; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); }
    .article__where { margin-top: 0; color: var(--muted); }
    .article__text { white-space: pre-wrap; line-height: 1.6; overflow-wrap: anywhere; }
    h2 { font-size: 1.1rem; }
    h3 { font-size: 1rem; }
    .point { margin: 0 0 0.5rem 1rem; padding-left: 0.75rem; border-left: 3px solid var(--border); }
    .point .article__text { margin: 0; }
    .subs { padding-left: 1.25rem; }
    .sub { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-bottom: 0.25rem; }
    .hint { color: var(--muted); font-size: 0.85rem; }
    .cited { margin-inline: -0.5rem; padding: 0.25rem 0.5rem; border-radius: var(--radius); background: var(--accent-soft); outline: none; scroll-margin-top: 5rem; }
    .cited-badge { margin: 0 0 0.25rem; color: var(--accent-strong); font-size: 0.8rem; font-weight: 700; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticleComponent {
  private readonly api = inject(ArticlesService);
  private readonly adminApi = inject(AdminService);
  private readonly auth = inject(AuthService);

  readonly id = input.required<string>();
  /** `?hl=`: the cited article (this one, or a point included in it). */
  readonly hl = input<string>();
  /** `?hli=`: the cited interpretation. */
  readonly hli = input<string>();

  protected readonly article = signal<ArticleDetail | null>(null);
  protected readonly errorKey = signal<string | null>(null);
  /** The sub-article being included or dissociated. */
  protected readonly busy = signal<number | null>(null);
  protected readonly admin = computed(() => !!this.auth.user()?.is_superuser);
  protected readonly included = computed(() => this.article()?.children.filter((c) => c.included) ?? []);
  protected readonly hlId = computed(() => Number(this.hl()) || null);
  protected readonly hliId = computed(() => Number(this.hli()) || null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly others = computed(() => this.article()?.children.filter((c) => !c.included) ?? []);
  private loading?: Subscription;

  constructor() {
    effect(() => {
      const id = Number(this.id());
      untracked(() => {
        this.article.set(null);
        this.fetch(id);
      });
    });
  }

  /** The cited article: the rule shown, or one of the points included in it. */
  protected cited(id: number): boolean {
    return this.hlId() === id;
  }

  /** Superadmin: read a sub-article as part of this rule, or as a rule of its own. */
  protected setIncluded(child: SubArticle, included: boolean): void {
    if (this.busy() !== null) return;
    this.busy.set(child.id);
    this.errorKey.set(null);
    this.adminApi.adminArticlesPartialUpdate({ id: child.id, patchedArticleIncluded: { included } }).subscribe({
      next: () => {
        this.busy.set(null);
        this.fetch(Number(this.id()));
      },
      error: (err: unknown) => {
        this.busy.set(null);
        this.errorKey.set(apiErrorKey(err));
      },
    });
  }

  private fetch(id: number): void {
    this.loading?.unsubscribe();
    this.errorKey.set(null);
    this.loading = this.api.articlesRetrieve({ id }).subscribe({
      next: (a) => {
        this.article.set(a);
        this.reveal();
      },
      error: (err: unknown) => this.errorKey.set(apiErrorKey(err)),
    });
  }

  /** Bring the cited passage into view, and give it the focus for screen readers. */
  private reveal(): void {
    if (this.hlId() === null && this.hliId() === null) return;
    setTimeout(() => {
      const cited = this.host.nativeElement.querySelector<HTMLElement>('.cited');
      if (!cited) return;
      cited.tabIndex = -1;
      cited.scrollIntoView?.({ block: 'center' });
      cited.focus({ preventScroll: true });
    });
  }
}
