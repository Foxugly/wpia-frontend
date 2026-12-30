import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

/** Questions to start with, on the empty page: a tap asks one. */
@Component({
  selector: 'app-chat-examples',
  standalone: true,
  imports: [TranslocoPipe],
  template: `
    <div class="examples" role="group" [attr.aria-label]="'chat.examples' | transloco">
      <p>{{ 'chat.examples' | transloco }}</p>
      @for (n of [1, 2, 3, 4]; track n) {
        @let example = 'chat.example_' + n | transloco;
        <button type="button" class="example" (click)="picked.emit(example)">{{ example }}</button>
      }
    </div>
  `,
  styles: `
    :host { display: block; width: min(30rem, 100%); }
    .examples { display: grid; gap: 0.5rem; }
    p { margin: 0; color: var(--muted); font-size: 0.9rem; }
    .example { padding: 0.65rem 1rem; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .example:hover { border-color: var(--accent); }
    .example:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatExamplesComponent {
  readonly picked = output<string>();
}
