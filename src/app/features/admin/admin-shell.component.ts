import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

/** `/admin/*` (superadmin): its own menu above the pages. */
@Component({
  selector: 'app-admin-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslocoPipe, PageHeaderComponent],
  template: `
    <app-page-header [title]="'chrome.nav.admin' | transloco" icon="pi-cog" />
    <nav [attr.aria-label]="'chrome.nav.admin' | transloco">
      @for (p of pages; track p) { <a [routerLink]="p" routerLinkActive="active">{{ 'admin.nav.' + p | transloco }}</a> }
    </nav>
    <router-outlet />
  `,
  styles: `
    nav { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: 1.25rem; }
    a { padding: .35rem .75rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--ink-soft); }
    a.active { border-color: var(--accent); color: var(--accent-strong); font-weight: 600; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminShellComponent {
  protected readonly pages = ['versions', 'interpretations', 'glossary', 'feedback', 'users', 'plans', 'costs'];
}
