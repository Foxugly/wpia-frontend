import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';
import { TextareaModule } from '@openng/optimus-ui/textarea';

import { AdminService, DraftRequest } from '../../api';
import { AdminPage } from './admin-page';
import { InterpretationCountsService } from './interpretation-counts.service';

/**
 * « Faire rédiger par Claude »: the superadmin says what is wrong with an answer, Claude drafts an
 * interpretation, which opens in the interpretation form to be edited and validated.
 */
@Component({
  selector: 'app-propose-draft',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, ButtonModule, MessageModule, TextareaModule],
  template: `
    @if (!open()) {
      <p-button class="propose" size="small" severity="secondary" [outlined]="true" icon="pi pi-sparkles" [label]="'admin.drafts.propose' | transloco" (onClick)="open.set(true)" />
    } @else {
      <form class="draft-form" (ngSubmit)="submit()">
        <label [for]="'correction-' + key()">{{ 'admin.drafts.correction' | transloco }}</label>
        <textarea pTextarea class="correction" [id]="'correction-' + key()" name="correction" rows="3" [(ngModel)]="correction" [placeholder]="'admin.drafts.correction_help' | transloco"></textarea>
        @if (errorKey(); as k) { <p-message severity="error" [text]="k | transloco" role="alert" /> }
        <div class="admin-row">
          <p-button type="submit" size="small" icon="pi pi-sparkles" [label]="(busy() ? 'admin.drafts.drafting' : 'admin.drafts.ask') | transloco" [loading]="busy()" [disabled]="!correction.trim()" />
          <p-button size="small" severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="open.set(false)" />
        </div>
      </form>
    }
  `,
  styles: `
    // Its button sits in the card's action row (.card-actions); the opened form takes a full line.
    :host { display: contents; }
    .draft-form { display: grid; flex: 1 1 100%; gap: 0.5rem; margin-top: 0.5rem; }
    .draft-form label { font-weight: 600; font-size: 0.9rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProposeDraftComponent extends AdminPage {
  private readonly api = inject(AdminService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly counts = inject(InterpretationCountsService);
  /** The answer, as a « Questions à traiter » row. */
  readonly question = input<number | null>(null);
  /** The answer, as a report. */
  readonly feedback = input<number | null>(null);
  protected readonly open = signal(false);
  protected correction = '';

  protected key(): string {
    return `${this.question() ?? ''}-${this.feedback() ?? ''}`;
  }

  protected submit(): void {
    const correction = this.correction.trim();
    if (!correction) return;
    const draftRequest: DraftRequest = { correction };
    const question = this.question();
    const feedback = this.feedback();
    if (question !== null) draftRequest.question = question;
    else if (feedback !== null) draftRequest.feedback = feedback;
    this.save(
      this.api.adminInterpretationsDraft({ draftRequest }),
      (draft) => {
        this.counts.refresh();
        void this.router.navigate(['..', 'interpretations'], { relativeTo: this.route, queryParams: { draft: draft.id } });
      },
      false,
    );
  }
}
