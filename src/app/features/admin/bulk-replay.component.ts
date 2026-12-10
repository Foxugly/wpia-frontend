import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';
import { TagModule } from '@openng/optimus-ui/tag';
import { ToggleSwitchModule } from '@openng/optimus-ui/toggleswitch';
import { Subscription } from 'rxjs';

import { AdminService, RelatedQuestion, RelatedReplays, Replay } from '../../api';
import { apiErrorKey } from '../../shared/errors/api-errors';
import { AdminPage } from './admin-page';
import { usd } from './costs.component';
import { ReplayComponent } from './replay.component';

/** One question replayed: its new answer, or the error that stopped the run. */
interface Replayed {
  question: RelatedQuestion;
  replay: Replay | null;
  errorKey: string | null;
}

/**
 * « Rejouer les questions signalées liées »: the flagged questions a validated interpretation answers,
 * replayed one after the other through the single replay (each up to minutes, no quota), after the
 * superadmin confirmed their number and estimated cost. « Arrêter » lets the running one finish (it is
 * paid already) and asks no more; an error stops the run too. Each result is shown as a single replay.
 */
@Component({
  selector: 'app-bulk-replay',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, ButtonModule, MessageModule, TagModule, ToggleSwitchModule, ReplayComponent],
  template: `
    @if (errorKey(); as k) { <p-message severity="error" [text]="k | transloco" role="alert" /> }
    @if (related(); as r) {
      @if (!r.count) {
        <p class="muted bulk-none">{{ 'admin.bulk_replay.none' | transloco }}</p>
      } @else {
        @if (!running() && !confirming() && left() > 0) {
          <p-button class="bulk-start" size="small" severity="secondary" [outlined]="true" icon="pi pi-replay" [label]="'admin.bulk_replay.start' | transloco: { n: left() }" (onClick)="confirming.set(true)" />
        }
        @if (confirming()) {
          <div class="bulk-confirm admin-row" role="alertdialog">
            <p-message severity="warn" [text]="(cost() ? 'admin.bulk_replay.confirm' : 'admin.bulk_replay.confirm_unknown') | transloco: { n: left(), cost: cost() }" />
            <p-button class="bulk-go" size="small" icon="pi pi-play" [label]="'common.confirm' | transloco" (onClick)="start()" />
            <p-button class="bulk-cancel" size="small" severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="confirming.set(false)" />
          </div>
        }
        @if (running() || position() > 0) {
          <div class="bulk-progress admin-row" role="status">
            <progress [max]="r.count" [value]="position()"></progress>
            <span>{{ 'admin.bulk_replay.progress' | transloco: { done: position(), n: r.count } }}</span>
            @if (running()) {
              <p-button class="bulk-stop" size="small" severity="danger" [outlined]="true" icon="pi pi-stop" [label]="(stopping() ? 'admin.bulk_replay.stopping' : 'admin.bulk_replay.stop') | transloco" [disabled]="stopping()" (onClick)="stopping.set(true)" />
            }
          </div>
        }
        @for (row of results(); track row.question.id) {
          <article class="bulk-row">
            @if (row.question.drafted_from) { <p-tag class="drafted-from" severity="info" [value]="'admin.bulk_replay.drafted_from' | transloco" /> }
            @if (row.replay; as given) {
              <app-replay [question]="row.question.id" [given]="given" />
              <label class="admin-row">
                <p-toggleswitch class="handled" [ngModel]="row.question.handled" (ngModelChange)="mark(row, $event)" [inputId]="'bulk-' + row.question.id" />
                <span>{{ 'admin.questions.handled' | transloco }}</span>
              </label>
            } @else {
              <p><strong>{{ row.question.question }}</strong></p>
              @if (row.errorKey; as k) { <p-message severity="error" [text]="k | transloco" role="alert" /> }
            }
          </article>
        }
      }
    }
  `,
  styles: `
    :host { display: grid; gap: 0.5rem; }
    .bulk-confirm, .bulk-progress { align-items: center; }
    .bulk-progress progress { width: 12rem; }
    .bulk-row { display: grid; gap: 0.25rem; justify-items: stretch; }
    .bulk-row p-tag { justify-self: start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BulkReplayComponent extends AdminPage implements OnInit, OnDestroy {
  private readonly api = inject(AdminService);
  /** The validated interpretation. */
  readonly interpretation = input.required<number>();
  protected readonly related = signal<RelatedReplays | null>(null);
  protected readonly confirming = signal(false);
  protected readonly running = signal(false);
  protected readonly stopping = signal(false);
  /** How many were asked (the next one's index). */
  protected readonly position = signal(0);
  protected readonly results = signal<Replayed[]>([]);
  protected readonly left = computed(() => (this.related()?.count ?? 0) - this.position());
  /** What the ones left should cost; null when unknown. */
  protected readonly cost = computed(() => {
    const unit = this.related()?.unit_cost;
    return unit == null ? null : usd(String(Number(unit) * this.left()));
  });
  private call?: Subscription;

  ngOnInit(): void {
    this.load(this.api.adminInterpretationsReplays({ id: this.interpretation() }), (r) => this.related.set(r));
  }

  ngOnDestroy(): void {
    this.call?.unsubscribe();
  }

  protected start(): void {
    this.confirming.set(false);
    this.stopping.set(false);
    this.running.set(true);
    // A question that failed is asked again.
    this.results.update((list) => list.filter((r) => r.replay));
    this.next();
  }

  private next(): void {
    const question = this.related()?.questions[this.position()];
    if (!question || this.stopping()) {
      this.running.set(false);
      return;
    }
    this.call = this.api.adminReplay({ replayRequest: { question: question.id } }).subscribe({
      next: (replay) => {
        this.results.update((list) => [...list, { question, replay, errorKey: null }]);
        this.position.update((n) => n + 1);
        this.next();
      },
      error: (err: unknown) => {
        this.results.update((list) => [...list, { question, replay: null, errorKey: apiErrorKey(err) }]);
        this.running.set(false);
      },
    });
  }

  protected mark(row: Replayed, handled: boolean): void {
    this.save(this.api.adminQuestionsPartialUpdate({ id: row.question.id, patchedQuestionGap: { handled } }), () =>
      this.results.update((list) => list.map((r) => (r === row ? { ...r, question: { ...r.question, handled } } : r))),
    );
  }
}
