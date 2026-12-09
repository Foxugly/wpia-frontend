import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminFeedback, AdminService } from '../../api';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AdminPage } from './admin-page';

/** `/admin/feedback`: the answers users reported. */
@Component({
  selector: 'app-admin-feedback',
  standalone: true,
  imports: [DatePipe, TranslocoPipe, ButtonModule, MessageModule, EmptyStateComponent],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    @for (f of rows(); track f.id) {
      <article class="card" [class.card--done]="f.handled">
        <span class="muted">{{ f.email }} · {{ f.created_at | date: 'dd/MM/yyyy HH:mm' }}</span>
        <p><strong>{{ f.question }}</strong></p>
        <p>{{ f.answer }}</p>
        @if (f.comment) { <p><i class="pi pi-flag" aria-hidden="true"></i> {{ f.comment }}</p> }
        <p-button class="handle" size="small" severity="secondary" [outlined]="true" [label]="(f.handled ? 'admin.feedback.reopen' : 'admin.feedback.handle') | transloco" (onClick)="handle(f)" />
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

  protected handle(f: AdminFeedback): void {
    this.save(this.api.adminFeedbackPartialUpdate({ id: f.id, patchedAdminFeedback: { handled: !f.handled } }), (updated) =>
      this.rows.update((list) => list.map((r) => (r.id === updated.id ? updated : r))),
    );
  }
}
