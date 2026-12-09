import { ChangeDetectionStrategy, Component, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { DialogModule } from '@openng/optimus-ui/dialog';

/** The sections of the guide and how many points each has (`admin.guide.<key>.<n>`). */
export const GUIDE: { key: string; points: number; ordered?: boolean }[] = [
  { key: 'what', points: 3 },
  { key: 'drafts', points: 3 },
  { key: 'edition', points: 6 },
  { key: 'example', points: 5, ordered: true },
  { key: 'languages', points: 3 },
  { key: 'history', points: 2 },
];

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

/** « Comment ça marche ? »: interpretations explained in plain words, with a worked example. */
@Component({
  selector: 'app-interpretations-guide',
  standalone: true,
  imports: [TranslocoPipe, DialogModule],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [dismissableMask]="true"
      [header]="'admin.guide.title' | transloco"
      [style]="{ width: 'min(44rem, 95vw)' }"
    >
      <div class="guide">
        @for (s of sections; track s.key) {
          <section [class]="'guide-' + s.key">
            <h3>{{ 'admin.guide.' + s.key + '.title' | transloco }}</h3>
            @if (s.ordered) {
              <ol>@for (n of s.items; track n) { <li>{{ 'admin.guide.' + s.key + '.' + n | transloco }}</li> }</ol>
            } @else {
              <ul>@for (n of s.items; track n) { <li>{{ 'admin.guide.' + s.key + '.' + n | transloco }}</li> }</ul>
            }
          </section>
        }
      </div>
    </p-dialog>
  `,
  styles: `
    .guide { display: grid; gap: 0.75rem; }
    h3 { margin: 0 0 0.25rem; font-size: 1rem; }
    ul, ol { margin: 0; padding-left: 1.25rem; display: grid; gap: 0.25rem; }
    .guide-example { padding: 0.5rem 0.75rem; border-left: 3px solid var(--border); background: var(--surface-2, transparent); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InterpretationsGuideComponent {
  readonly visible = model(false);
  protected readonly sections = GUIDE.map((s) => ({ ...s, items: range(s.points) }));
}
