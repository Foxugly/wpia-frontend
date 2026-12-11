import { ChangeDetectionStrategy, Component, effect, inject, model, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { DialogModule } from '@openng/optimus-ui/dialog';
import { MessageModule } from '@openng/optimus-ui/message';
import { TagModule } from '@openng/optimus-ui/tag';

import { AdminService, Interpretation, Revision } from '../../api';
import { LocalDatePipe } from '../../core/i18n/local-date';
import { apiErrorKey } from '../../shared/errors/api-errors';

/** « Historique »: the revisions of an interpretation, the latest first, each one opened on demand. */
@Component({
  selector: 'app-interpretation-history',
  standalone: true,
  imports: [LocalDatePipe, TranslocoPipe, ButtonModule, DialogModule, MessageModule, TagModule],
  template: `
    <p-dialog
      [visible]="!!note()"
      (visibleChange)="$event || note.set(null)"
      [modal]="true"
      [dismissableMask]="true"
      [header]="'admin.history.title' | transloco: { title: note()?.title ?? '' }"
      [style]="{ width: 'min(48rem, 95vw)' }"
    >
      @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
      @if (rows() === null) { <p class="muted">{{ 'admin.history.loading' | transloco }}</p> }
      <ol class="revisions">
        @for (r of rows() ?? []; track r.id) {
          <li class="revision">
            <button type="button" class="head" [attr.aria-expanded]="open() === r.id" (click)="open.set(open() === r.id ? null : r.id)">
              <i class="pi" [class.pi-chevron-down]="open() === r.id" [class.pi-chevron-right]="open() !== r.id" aria-hidden="true"></i>
              <strong>{{ 'admin.history.action.' + r.action | transloco }}</strong>
              <span class="muted">{{ r.at | localDate }} · {{ r.user ?? ('admin.history.nobody' | transloco) }}</span>
              @if (r.status === 'draft') { <p-tag severity="info" [value]="'admin.drafts.drafts' | transloco" /> }
            </button>
            @if (open() === r.id) {
              <div class="body">
                <p class="muted">{{ r.version_label }} · {{ numbers(r) }}</p>
                <p><strong>{{ r.title }}</strong></p>
                @if (r.diff; as diff) {
                  <p class="text diff" [attr.aria-label]="'admin.history.diff' | transloco">@for (d of diff; track $index) {@if (d.op === 'insert') {<ins>{{ d.text }}</ins>} @else if (d.op === 'delete') {<del>{{ d.text }}</del>} @else {<span>{{ d.text }}</span>}}</p>
                } @else {
                  <p class="text">{{ r.text }}</p>
                }
                @if (r.origin) { <p class="muted">{{ r.origin }}</p> }
              </div>
            }
          </li>
        }
      </ol>
    </p-dialog>
  `,
  styles: `
    .revisions { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
    .revision { border: 1px solid var(--border); border-radius: var(--radius); }
    .head { all: unset; cursor: pointer; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.5rem 0.75rem; width: 100%; box-sizing: border-box; }
    .head:focus-visible { outline: 2px solid var(--accent, currentColor); }
    .body { padding: 0 0.75rem 0.5rem; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; }
    ins { background: color-mix(in srgb, var(--success, green) 20%, transparent); text-decoration: none; }
    del { background: color-mix(in srgb, var(--danger, red) 20%, transparent); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InterpretationHistoryComponent {
  private readonly api = inject(AdminService);
  /** The interpretation whose history is shown; null: closed. */
  readonly note = model<Interpretation | null>(null);
  protected readonly rows = signal<Revision[] | null>(null);
  protected readonly open = signal<number | null>(null);
  protected readonly errorKey = signal<string | null>(null);

  constructor() {
    effect(() => {
      const note = this.note();
      if (note) untracked(() => this.fetch(note));
    });
  }

  private fetch(note: Interpretation): void {
    this.rows.set(null);
    this.open.set(null);
    this.errorKey.set(null);
    this.api.adminInterpretationsHistory({ id: note.id }).subscribe({
      next: (rows) => {
        if (this.note()?.id !== note.id) return;
        this.rows.set(rows);
        this.open.set(rows[0]?.id ?? null);
      },
      error: (err: unknown) => this.errorKey.set(apiErrorKey(err)),
    });
  }

  protected numbers(r: Revision): string {
    return r.articles.map((a) => a.number).join(', ');
  }
}
