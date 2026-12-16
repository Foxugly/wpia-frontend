import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminFeedback, AdminService, Cited } from '../../api';
import { LocalDatePipe } from '../../core/i18n/local-date';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AdminPage } from './admin-page';
import { QuestionCountsService } from './question-counts.service';
import { CitedArticlesComponent } from './cited-articles.component';
import { ProposeDraftComponent } from './propose-draft.component';
import { onArticle } from './questions.component';
import { ReplayComponent } from './replay.component';
import { AnswerTextComponent } from './answer-text.component';

/** `/admin/feedback`: the answers users reported. */
@Component({
  selector: 'app-admin-feedback',
  standalone: true,
  imports: [LocalDatePipe, TranslocoPipe, ButtonModule, MessageModule, EmptyStateComponent, CitedArticlesComponent, ProposeDraftComponent, ReplayComponent, AnswerTextComponent],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    @for (f of rows(); track f.id) {
      <article class="card" [class.card--done]="f.handled">
        <span class="muted">{{ f.email }} · {{ f.created_at | localDate }}</span>
        <p><strong>{{ f.question }}</strong></p>
        <app-answer-text class="answer" [text]="f.answer" />
        @if (f.comment) { <p><i class="pi pi-flag" aria-hidden="true"></i> {{ f.comment }}</p> }
        <app-cited-articles [citations]="f.citations" (interpret)="interpret(f, $event)" />
        <div class="card-actions">
          <p-button class="handle" size="small" severity="secondary" [outlined]="true" [label]="(f.handled ? 'admin.feedback.reopen' : 'admin.feedback.handle') | transloco" (onClick)="handle(f)" />
          <app-propose-draft [feedback]="f.id" />
          <app-replay [feedback]="f.id" />
        </div>
      </article>
    } @empty {
      <app-empty-state icon="pi-flag" tone="gray" [title]="'admin.feedback.none' | transloco" />
    }
    @if (rows().length < count()) { <p-button severity="secondary" [label]="'admin.more' | transloco" (onClick)="fetch()" /> }
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeedbackComponent extends AdminPage {
  private readonly api = inject(AdminService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly counts = inject(QuestionCountsService);
  protected readonly rows = signal<AdminFeedback[]>([]);
  protected readonly count = signal(0);
  private page = 0;

  constructor() {
    super();
    this.fetch();
  }

  protected fetch(): void {
    this.page += 1;
    this.load(this.api.adminFeedbackList({ page: this.page }), (p) => {
      this.count.set(p.count);
      this.rows.update((list) => [...list, ...p.results]);
    });
  }

  /** The interpretation form on the cited article; saving it handles this report. */
  protected interpret(f: AdminFeedback, cited: Cited): void {
    const queryParams = onArticle({ feedback: String(f.id), text: f.question }, cited);
    void this.router.navigate(['..', 'interpretations'], { relativeTo: this.route, queryParams });
  }

  protected handle(f: AdminFeedback): void {
    this.save(this.api.adminFeedbackPartialUpdate({ id: f.id, patchedAdminFeedback: { handled: !f.handled } }), (updated) => {
      this.rows.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
      this.counts.refresh();
    });
  }
}
