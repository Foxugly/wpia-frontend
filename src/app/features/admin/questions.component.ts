import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';
import { TagModule } from '@openng/optimus-ui/tag';
import { ToggleSwitchModule } from '@openng/optimus-ui/toggleswitch';

import { AdminQuestionsListRequestParams, AdminService, Cited, QuestionGap } from '../../api';
import { LocalDatePipe } from '../../core/i18n/local-date';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AdminPage } from './admin-page';
import { CitedArticlesComponent } from './cited-articles.component';
import { ProposeDraftComponent } from './propose-draft.component';
import { QuestionCountsService } from './question-counts.service';
import { ReplayComponent } from './replay.component';
import { AnswerTextComponent } from './answer-text.component';

export type GapReason = NonNullable<AdminQuestionsListRequestParams['reason']>;
export const GAP_REASONS: GapReason[] = ['not_covered', 'feedback', 'citation_unread'];
export const GAP_PERIODS = [7, 30, 90, 365];

/**
 * The query parameters `/admin/interpretations` reads to start from a question (`question`)
 * or a report (`feedback`), on the article an answer cited (`version` + `article`).
 */
export interface FromQuestion {
  question?: string;
  feedback?: string;
  text: string;
  version?: string;
  article?: string;
}

/** The same, on the article `c`. */
export const onArticle = (base: FromQuestion, c: Cited): FromQuestion => ({ ...base, version: String(c.version), article: String(c.article) });

/** `/admin/questions`: the answers not covered or reported, to fill the gaps of the rules (`?reason=` presets the filter). */
@Component({
  selector: 'app-admin-questions',
  standalone: true,
  imports: [LocalDatePipe, FormsModule, TranslocoPipe, ButtonModule, MessageModule, TagModule, ToggleSwitchModule, EmptyStateComponent, CitedArticlesComponent, ProposeDraftComponent, ReplayComponent, AnswerTextComponent],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    @if (replaying(); as id) {
      <article class="card replay-card">
        <div class="admin-row">
          <strong>{{ 'admin.replay.title' | transloco }}</strong>
          <p-button size="small" severity="secondary" [text]="true" icon="pi pi-times" [ariaLabel]="'common.cancel' | transloco" (onClick)="replaying.set(null)" />
        </div>
        <app-replay [question]="id" [autostart]="true" />
      </article>
    }
    <div class="admin-toolbar">
      <div class="admin-filters">
        <select class="reason-filter" name="reason" [(ngModel)]="reason" (ngModelChange)="fetch(1)" [attr.aria-label]="'admin.questions.reason' | transloco">
          <option value="">— {{ 'admin.questions.reason' | transloco }} —</option>
          @for (r of reasons; track r) { <option [value]="r">{{ 'admin.questions.' + r | transloco }}</option> }
        </select>
        <select class="handled-filter" name="handled" [(ngModel)]="handled" (ngModelChange)="fetch(1)" [attr.aria-label]="'admin.state' | transloco">
          <option value="">— {{ 'admin.state' | transloco }} —</option>
          <option value="false">{{ 'admin.questions.open' | transloco }}</option>
          <option value="true">{{ 'admin.questions.handled' | transloco }}</option>
        </select>
        <select class="period-filter" name="days" [(ngModel)]="days" (ngModelChange)="fetch(1)" [attr.aria-label]="'admin.questions.period' | transloco">
          <option value="">{{ 'admin.questions.all_time' | transloco }}</option>
          @for (d of periods; track d) { <option [value]="'' + d">{{ 'admin.questions.last_days' | transloco: { days: d } }}</option> }
        </select>
      </div>
    </div>
    @for (q of rows(); track q.id) {
      <article class="card gap" [class.card--done]="q.handled">
        <div class="admin-row">
          <span class="muted">{{ q.email }} · {{ q.created_at | localDate }}</span>
          @for (r of q.reasons; track r) {
            <p-tag [severity]="r === 'feedback' ? 'danger' : 'warn'" [value]="'admin.questions.' + r | transloco" />
          }
        </div>
        <p><strong>{{ q.question }}</strong></p>
        <app-answer-text class="muted answer" [text]="q.answer" />
        @if (q.comment) { <p><i class="pi pi-flag" aria-hidden="true"></i> {{ q.comment }}</p> }
        @if (q.unread_citations.length) {
          <p class="unread-citations"><i class="pi pi-exclamation-triangle" aria-hidden="true"></i> {{ 'admin.questions.unread_citations' | transloco: { numbers: q.unread_citations.join(', ') } }}</p>
        }
        <app-cited-articles [citations]="q.citations" (interpret)="interpret(q, $event)" />
        <div class="card-actions">
          <label class="admin-row">
            <p-toggleswitch class="handled" [ngModel]="q.handled" (ngModelChange)="mark(q, $event)" [inputId]="'gap-' + q.id" />
            <span>{{ 'admin.questions.handled' | transloco }}</span>
          </label>
          @if (q.question) {
            <p-button class="interpret" size="small" severity="secondary" [outlined]="true" icon="pi pi-pencil" [label]="'admin.questions.interpret' | transloco" (onClick)="interpret(q)" />
            <app-propose-draft [question]="q.id" />
            <app-replay [question]="q.id" />
          }
        </div>
      </article>
    } @empty {
      <app-empty-state icon="pi-check-circle" tone="gray" [title]="'admin.questions.none' | transloco" />
    }
    @if (rows().length < count()) { <p-button severity="secondary" [label]="'admin.more' | transloco" (onClick)="fetch(page + 1)" /> }
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionsComponent extends AdminPage {
  private readonly api = inject(AdminService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly counts = inject(QuestionCountsService);
  protected readonly reasons = GAP_REASONS;
  protected readonly periods = GAP_PERIODS;
  protected readonly rows = signal<QuestionGap[]>([]);
  protected readonly count = signal(0);
  protected reason: GapReason | '' = '';
  /** Open ones first: what is left to do. */
  protected handled: 'true' | 'false' | '' = 'false';
  protected days = '';
  protected page = 1;
  /** The answer replayed on arrival (`?replay=`: an interpretation drafted from it was just validated). */
  protected readonly replaying = signal<number | null>(null);

  constructor() {
    super();
    const replay = Number(this.route.snapshot.queryParamMap.get('replay'));
    if (replay > 0) this.replaying.set(replay);
    // `?reason=feedback`: the reported answers (the old « Signalements » page lands here).
    const reason = this.route.snapshot.queryParamMap.get('reason');
    if ((GAP_REASONS as string[]).includes(reason ?? '')) this.reason = reason as GapReason;
    this.fetch(1);
  }

  protected fetch(page: number): void {
    this.page = page;
    const params: AdminQuestionsListRequestParams = { page };
    if (this.reason) params.reason = this.reason;
    if (this.handled) params.handled = this.handled === 'true';
    if (this.days) params.days = Number(this.days);
    this.load(this.api.adminQuestionsList(params), (p) => {
      this.count.set(p.count);
      this.rows.update((list) => (page === 1 ? p.results : [...list, ...p.results]));
    });
  }

  protected mark(q: QuestionGap, handled: boolean): void {
    this.save(this.api.adminQuestionsPartialUpdate({ id: q.id, patchedQuestionGap: { handled } }), (updated) => {
      this.rows.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
      this.counts.refresh();
    });
  }

  /** The interpretation form, prefilled with the question; saving it marks this row handled. */
  protected interpret(q: QuestionGap, cited?: Cited): void {
    const base: FromQuestion = { question: String(q.id), text: q.question ?? '' };
    const queryParams = cited ? onArticle(base, cited) : base;
    void this.router.navigate(['..', 'interpretations'], { relativeTo: this.route, queryParams });
  }
}
