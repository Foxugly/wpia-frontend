import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { segments } from '../chat/segments';
import { plain } from './plain';

/**
 * An answer as the chat shows it: its **bold** in bold, its lines (lists) kept; its [n] markers
 * stripped (`plain`). Text bindings only, never innerHTML.
 */
@Component({
  selector: 'app-answer-text',
  standalone: true,
  template: `@for (s of parts(); track $index) {@if (s.strong) {<strong>{{ s.text }}</strong>} @else {<span>{{ s.text }}</span>}}`,
  styles: `
    :host { display: block; white-space: pre-wrap; overflow-wrap: anywhere; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnswerTextComponent {
  readonly text = input.required<string>();
  protected readonly parts = computed(() => segments(plain(this.text()), []));
}
