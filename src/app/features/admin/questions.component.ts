import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';
import { TagModule } from '@openng/optimus-ui/tag';
import { ToggleSwitchModule } from '@openng/optimus-ui/toggleswitch';

import { AdminQuestionsListRequestParams, AdminService, QuestionGap } from '../../api';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AdminPage } from './admin-page';

export type GapReason = NonNullable<AdminQuestionsListRequestParams['reason']>;
export const GAP_REASONS: GapReason[] = ['not_covered', 'feedback'];
export const GAP_PERIODS = [7, 30, 90, 365];

/** The query parameters `/admin/interpretations` reads to start from a question. */
export interface FromQuestion {
  question: string;
  text: string;
}

/** `/admin/questions`: the answers not covered or reported, to fill the gaps of the rules. */
@Component({
  selector: 'app-admin-questions',
  standalone: true,
  imports: [DatePipe, FormsModule, TranslocoPipe, ButtonModule, MessageModule, TagModule, ToggleSwitchModule, EmptyStateComponent],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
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
          <span class="muted">{{ q.email }} · {{ q.created_at | date: 'dd/MM/yyyy HH:mm' }}</span>
          @for (r of q.reasons; track r) {
            <p-tag [severity]="r === 'feedback' ? 'danger' : 'warn'" [value]="'admin.questions.' + r | transloco" />
          }
        </div>
        <p><strong>{{ q.question }}</strong></p>
        <p class="muted">{{ q.answer }}</p>
        @if (q.comment) { <p><i class="pi pi-flag" aria-hidden="true"></i> {{ q.comment }}</p> }
        <div class="admin-row">
          <label class="admin-row">
            <p-toggleswitch class="handled" [ngModel]="q.handled" (ngModelChange)="mark(q, $event)" [inputId]="'gap-' + q.id" />
            <span>{{ 'admin.questions.handled' | transloco }}</span>
          </label>
          @if (q.question) {
            <p-button class="interpret" size="small" severity="secondary" [outlined]="true" icon="pi pi-book" [label]="'admin.questions.interpret' | transloco" (onClick)="interpret(q)" />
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
  protected readonly reasons = GAP_REASONS;
  protected readonly periods = GAP_PERIODS;
  protected readonly rows = signal<QuestionGap[]>([]);
  protected readonly count = signal(0);
  protected reason: GapReason | '' = '';
  /** Open ones first: what is left to do. */
  protected handled: 'true' | 'false' | '' = 'false';
  protected days = '';
  protected page = 1;

  constructor() {
    super();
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
    this.save(this.api.adminQuestionsPartialUpdate({ id: q.id, patchedQuestionGap: { handled } }), (updated) =>
      this.rows.update((list) => list.map((r) => (r.id === updated.id ? updated : r))),
    );
  }

  /** The interpretation form, prefilled with the question; saving it marks this row handled. */
  protected interpret(q: QuestionGap): void {
    const queryParams: FromQuestion = { question: String(q.id), text: q.question ?? '' };
    void this.router.navigate(['..', 'interpretations'], { relativeTo: this.route, queryParams });
  }
}
