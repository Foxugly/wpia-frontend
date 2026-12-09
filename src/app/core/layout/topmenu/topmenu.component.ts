import { Component, computed, inject, input, signal, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TooltipModule } from '@openng/optimus-ui/tooltip';
import { TranslocoPipe } from '@jsverse/transloco';
import { AuthService } from '../../auth/auth.service';
import { ThemeService } from '../../theme/theme.service';
import { LanguageSwitcherComponent } from '../../i18n/language-switcher/language-switcher.component';
import { UserMenuComponent } from '../user-menu/user-menu.component';

interface NavLink {
  label: string;
  icon: string;
  link: string;
  exact?: boolean;
}

/**
 * Fleet-standard topmenu (STANDARD-frontend-layout.md §Topmenu): 3 zones
 * (brand / nav / actions), `[mode]` public|authenticated, borderless action
 * triggers (theme → language → user) and a
 * responsive hamburger drawer below 1024px. SNAPSHOT of FoxRunner_frontend,
 * with Fleet's nav (overview, box, inventory).
 */
@Component({
  selector: 'app-topmenu',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    TooltipModule,
    TranslocoPipe,
    LanguageSwitcherComponent,
    UserMenuComponent,
  ],
  templateUrl: './topmenu.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './topmenu.component.scss',
})
export class TopmenuComponent {
  private readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly menuOpen = signal(false);

  /** Fleet-standard chrome mode; drives which nav (public vs app) is shown. */
  readonly mode = input<'public' | 'authenticated'>('authenticated');

  /** Brand target: login for guests, the app for the authenticated shell. */
  readonly brandLink = computed(() => (this.mode() === 'public' ? '/login' : '/'));

  /** No public nav (no public pages yet); authenticated nav = questions, rules, administration. */
  readonly links = computed<NavLink[]>(() =>
    this.mode() === 'public'
      ? []
      : [
          { label: 'chrome.nav.chat', icon: 'pi pi-comments', link: '/chat' },
          { label: 'chrome.nav.rules', icon: 'pi pi-book', link: '/rules' },
          ...(this.auth.user()?.is_superuser ? [{ label: 'chrome.nav.admin', icon: 'pi pi-cog', link: '/admin' }] : []),
        ],
  );

  toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }
}
