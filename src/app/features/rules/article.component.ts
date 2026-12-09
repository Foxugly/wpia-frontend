import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { MessageModule } from '@openng/optimus-ui/message';
import { Subscription } from 'rxjs';

import { ArticleDetail, ArticlesService } from '../../api';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { apiErrorKey } from '../../shared/errors/api-errors';

/** `/rules/article/:id`: one article, what a citation links to. */
@Component({
  selector: 'app-article',
  standalone: true,
  imports: [RouterLink, TranslocoPipe, MessageModule, PageHeaderComponent],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    @if (article(); as a) {
      <app-page-header [title]="a.number + ' ' + a.title" icon="pi-book">
        <a slot="left" routerLink="/rules" [queryParams]="a.version.active ? { v: a.version.id } : {}">{{ 'rules.back' | transloco }}</a>
      </app-page-header>
      <div class="article">
        <p class="article__where">{{ a.version.source }} {{ a.version.edition }} · {{ a.section }}</p>
        @if (!a.version.active) { <p-message class="old-version" severity="warn" [text]="'rules.old_version' | transloco" /> }
        <p class="article__text">{{ a.text }}</p>
        @if (a.parent; as parent) { <a [routerLink]="['/rules/article', parent]">{{ 'rules.parent' | transloco }}</a> }
        @if (a.interpretations.length) {
          <h2>{{ 'rules.interpretations' | transloco }}</h2>
          @for (i of a.interpretations; track $index) {
            <h3>{{ i.title }}</h3>
            <p class="article__text">{{ i.text }}</p>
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
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticleComponent {
  private readonly api = inject(ArticlesService);

  readonly id = input.required<string>();

  protected readonly article = signal<ArticleDetail | null>(null);
  protected readonly errorKey = signal<string | null>(null);
  private loading?: Subscription;

  constructor() {
    effect(() => {
      const id = Number(this.id());
      untracked(() => {
        this.loading?.unsubscribe();
        this.article.set(null);
        this.errorKey.set(null);
        this.loading = this.api.articlesRetrieve({ id }).subscribe({
          next: (a) => this.article.set(a),
          error: (err: unknown) => this.errorKey.set(apiErrorKey(err)),
        });
      });
    });
  }
}
