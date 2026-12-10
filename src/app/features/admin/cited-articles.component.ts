import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { Cited } from '../../api';
import { CitationLabelPipe } from '../../shared/citation-label';

/** The articles an answer cited: one button each, to write an interpretation of it. */
@Component({
  selector: 'app-cited-articles',
  standalone: true,
  imports: [TranslocoPipe, CitationLabelPipe],
  template: `
    @if (citations().length) {
      <div class="cited-list">
        <span class="muted">{{ 'admin.cited.title' | transloco }}</span>
        @for (c of citations(); track c.position) {
          <span class="cited">
            <button
              type="button"
              [disabled]="c.article === null"
              [title]="(c.article === null ? 'admin.cited.gone' : 'admin.cited.interpret') | transloco"
              (click)="interpret.emit(c)"
            >
              <i class="pi pi-book" aria-hidden="true"></i> {{ c.label | citationLabel }}
            </button>
          </span>
        }
      </div>
    }
  `,
  styles: `
    .cited-list { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; margin: 0.25rem 0 0.5rem; }
    button {
      display: inline-flex; gap: 0.3rem; align-items: center; min-height: 2rem; padding: 0.2rem 0.6rem;
      border: 1px solid var(--border); border-radius: 999px; background: var(--surface); color: var(--ink);
      font: inherit; font-size: 0.85rem; cursor: pointer;
    }
    button:hover:not(:disabled), button:focus-visible { border-color: var(--accent-strong); color: var(--accent-strong); }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CitedArticlesComponent {
  readonly citations = input.required<Cited[]>();
  readonly interpret = output<Cited>();
}
