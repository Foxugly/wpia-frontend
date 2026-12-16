import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { TabsModule } from '@openng/optimus-ui/tabs';
import { filter, map } from 'rxjs';

import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { InterpretationCountsService } from './interpretation-counts.service';
import { QuestionCountsService } from './question-counts.service';

export { FEEDBACK_REDIRECT } from './admin-redirects';

/** The tabs. The reported answers have none of their own: « Questions » filters them (`FEEDBACK_REDIRECT`). */
export const ADMIN_PAGES = ['versions', 'interpretations', 'glossary', 'questions', 'users', 'plans', 'costs'] as const;

/** The admin page of a URL (`/fr/admin/users?x` → `users`), if any. */
export function adminPageOf(url: string): string | undefined {
  const segments = url.split(/[?#;]/)[0].split('/').filter(Boolean);
  const at = segments.lastIndexOf('admin');
  return at < 0 ? undefined : segments[at + 1];
}

/** `/admin/*` (superadmin): one Optimus tab per page, the route decides which. */
@Component({
  selector: 'app-admin-shell',
  standalone: true,
  imports: [RouterOutlet, TranslocoPipe, TabsModule, PageHeaderComponent],
  template: `
    <app-page-header [title]="'chrome.nav.admin' | transloco" icon="pi-cog" />
    <p-tabs class="admin-tabs" [value]="current()" (valueChange)="open($event)" [scrollable]="true">
      <p-tablist>
        @for (p of pages; track p) {
          <p-tab [value]="p" [attr.data-page]="p">
            {{ 'admin.nav.' + p | transloco }}
            @if (p === 'interpretations' && counts.waiting(); as n) {
              <span class="tab-count" [attr.aria-label]="'admin.interpretations.waiting_count' | transloco: { carry: counts.toCarry(), drafts: counts.drafts(), stale: counts.translationsStale() }">{{ n }}</span>
            }
            @if (p === 'questions' && questions.open(); as n) {
              <span class="tab-count" [attr.aria-label]="'admin.questions.open_count' | transloco: { count: n }">{{ n }}</span>
            }
          </p-tab>
        }
      </p-tablist>
    </p-tabs>
    <router-outlet />
  `,
  styles: `
    .admin-tabs { display: block; margin-bottom: 1.25rem; }
    /* Optimus 2 makes a tab flex (fleet rule, OPERATIONS.md §3.27). */
    :host ::ng-deep p-tab.p-tab { display: block; }
    .tab-count { display: inline-block; min-width: 1.25rem; margin-left: 0.35rem; padding: 0 0.35rem; border-radius: 999px; background: var(--warn); color: #fff; font-size: 0.75rem; font-weight: 700; line-height: 1.25rem; text-align: center; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminShellComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly pages = ADMIN_PAGES;
  protected readonly counts = inject(InterpretationCountsService);
  protected readonly questions = inject(QuestionCountsService);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly current = computed(() => adminPageOf(this.url()) ?? ADMIN_PAGES[0]);

  constructor() {
    this.counts.refresh();
    this.questions.refresh();
  }

  protected open(value: string | number | undefined): void {
    const page = String(value ?? '');
    if (!(ADMIN_PAGES as readonly string[]).includes(page) || page === adminPageOf(this.router.url)) return;
    void this.router.navigate([page], { relativeTo: this.route });
  }
}
