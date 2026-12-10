import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminService, EvalCase, Replay, ReplayRequest } from '../../api';
import { CitationLabelPipe } from '../../shared/citation-label';
import { AdminPage } from './admin-page';
import { AnswerTextComponent } from './answer-text.component';

/** Any source, in a test case (`run_eval`). */
const ANY = '*';
const UI_LANGUAGES = ['fr', 'nl', 'en', 'it', 'es'];

/** « frbn: 5.2, 5.3; world-aquatics: 5.2 » — the expected articles of a test case, to edit as text. */
export function formatExpected(expected: Record<string, string[]>): string {
  return Object.entries(expected)
    .map(([source, numbers]) => (source === ANY ? numbers.join(', ') : `${source}: ${numbers.join(', ')}`))
    .join('; ');
}

/**
 * The text back to `{source: numbers}`: groups split by « ; », « source: » before the numbers (none:
 * any source); empty: out of scope. Null when a group has a source but no number.
 */
export function parseExpected(text: string): Record<string, string[]> | null {
  const out: Record<string, string[]> = {};
  for (const group of text.split(';').map((g) => g.trim()).filter(Boolean)) {
    const colon = group.indexOf(':');
    const source = colon < 0 ? ANY : group.slice(0, colon).trim();
    const numbers = (colon < 0 ? group : group.slice(colon + 1)).split(/[,\s]+/).map((n) => n.trim()).filter(Boolean);
    if (!source || !numbers.length) return null;
    out[source] = [...new Set([...(out[source] ?? []), ...numbers])];
  }
  return out;
}

/**
 * « Rejouer la question »: the question of an answer asked again (no reuse, no quota), the new answer
 * next to the old one; then « Ajouter au jeu de test » with the articles it should find.
 */
@Component({
  selector: 'app-replay',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, CitationLabelPipe, ButtonModule, InputTextModule, MessageModule, AnswerTextComponent],
  template: `
    @if (!result()) {
      <p-button class="replay" size="small" severity="secondary" [outlined]="true" icon="pi pi-replay" [label]="(busy() ? 'admin.replay.running' : 'admin.replay.start') | transloco" [loading]="busy()" (onClick)="run()" />
    }
    @if (errorKey(); as k) { <p-message severity="error" [text]="k | transloco" role="alert" /> }
    @if (result(); as r) {
      <section class="replayed">
        <p><strong>{{ r.question }}</strong></p>
        <div class="sides">
          <div class="side old">
            <span class="muted">{{ 'admin.replay.before' | transloco }}</span>
            <app-answer-text class="text" [text]="r.previous_text" />
            <ul class="labels">@for (c of r.previous_citations; track c.position) { <li>{{ c.label | citationLabel }}</li> }</ul>
          </div>
          <div class="side new">
            <span class="muted">{{ 'admin.replay.after' | transloco }}</span>
            <app-answer-text class="text" [text]="r.text" />
            <ul class="labels">@for (c of r.citations; track c.position) { <li>{{ c.label | citationLabel }}</li> }</ul>
            @if (!r.covered) { <p class="muted">{{ 'admin.replay.not_covered' | transloco }}</p> }
          </div>
        </div>
        @if (added()) {
          <p-message class="added" severity="success" [text]="'admin.replay.added' | transloco" />
        } @else {
          <form class="eval-form" (ngSubmit)="add()">
            <label [for]="'expected-' + key()">{{ 'admin.replay.expected' | transloco }}</label>
            <input pInputText class="expected" [id]="'expected-' + key()" name="expected" [(ngModel)]="expected" [placeholder]="'admin.replay.expected_help' | transloco" />
            <label [for]="'language-' + key()">{{ 'admin.replay.language' | transloco }}</label>
            <select class="language" [id]="'language-' + key()" name="language" [(ngModel)]="language">
              <option value="">—</option>
              @for (l of languages; track l) { <option [value]="l">{{ l }}</option> }
            </select>
            @if (badExpected()) { <p-message severity="error" [text]="'admin.replay.bad_expected' | transloco" /> }
            <div class="admin-row">
              <p-button type="submit" class="add-case" size="small" icon="pi pi-plus" [label]="'admin.replay.add' | transloco" [loading]="busy()" />
              <p-button size="small" severity="secondary" [text]="true" [label]="'admin.replay.again' | transloco" (onClick)="run()" />
            </div>
          </form>
        }
      </section>
    }
  `,
  styles: `
    // Its button sits in the card's action row (.card-actions); the result takes a full line.
    :host { display: contents; }
    p-message { flex: 1 1 100%; }
    .replayed { display: grid; flex: 1 1 100%; gap: 0.5rem; margin-top: 0.5rem; padding: 0.5rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius); }
    .replayed p { margin: 0; }
    .sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 0.75rem; }
    .side { display: grid; gap: 0.25rem; align-content: start; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; }
    .labels { margin: 0; padding-left: 1.25rem; font-size: 0.85rem; }
    .eval-form { display: grid; gap: 0.4rem; }
    .eval-form label { font-weight: 600; font-size: 0.9rem; }
    .eval-form select { justify-self: start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplayComponent extends AdminPage implements OnInit {
  private readonly api = inject(AdminService);
  protected readonly languages = UI_LANGUAGES;
  /** The answer, as a « Questions à traiter » row (its id). */
  readonly question = input<number | null>(null);
  /** The answer, as a report. */
  readonly feedback = input<number | null>(null);
  /** Replay at once (opened from a just validated interpretation). */
  readonly autostart = input(false);
  /** Already replayed (« Rejouer les questions signalées liées »): shown, not asked again. */
  readonly given = input<Replay | null>(null);
  protected readonly result = signal<Replay | null>(null);
  protected readonly added = signal(false);
  protected readonly badExpected = signal(false);
  protected expected = '';
  protected language = '';

  ngOnInit(): void {
    const given = this.given();
    if (given) this.show(given);
    else if (this.autostart()) this.run();
  }

  protected key(): string {
    return `${this.question() ?? ''}-${this.feedback() ?? ''}`;
  }

  protected run(): void {
    const replayRequest: ReplayRequest = {};
    const question = this.question();
    const feedback = this.feedback();
    if (question !== null) replayRequest.question = question;
    else if (feedback !== null) replayRequest.feedback = feedback;
    this.save(
      this.api.adminReplay({ replayRequest }),
      (r) => this.show(r),
      false,
    );
  }

  private show(r: Replay): void {
    this.result.set(r);
    this.added.set(false);
    this.expected = formatExpected(r.expected);
  }

  /** The question and the articles it should find, in the database's test set (`run_eval --from-db`). */
  protected add(): void {
    const r = this.result();
    const articles = parseExpected(this.expected);
    this.badExpected.set(articles === null);
    if (!r || articles === null) return;
    const evalCase = { question: r.question, language: this.language, articles, message: this.question() } as EvalCase;
    this.save(this.api.adminEvalCasesCreate({ evalCase }), () => this.added.set(true));
  }
}
