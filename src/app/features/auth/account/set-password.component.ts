import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';
import { PasswordModule } from '@openng/optimus-ui/password';

import { AuthService as AuthApi } from '../../../api';
import { LanguageService } from '../../../core/i18n/language.service';
import { AuthCardComponent } from '../../../shared/components/auth-card/auth-card.component';
import { accountErrorKey, samePasswords } from './account-errors';
import { useLinkLanguage } from './link-language';

/** Choose a password, from a reset link, an invitation (route data `invite`) or a
 *  registration (`invite` and `signup`: the same key, other words). */
@Component({
  selector: 'app-set-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TranslocoPipe, ButtonModule, MessageModule, PasswordModule, AuthCardComponent],
  templateUrl: './set-password.component.html',
  styleUrl: './account.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetPasswordComponent {
  private readonly api = inject(AuthApi);
  private readonly route = inject(ActivatedRoute);

  protected readonly invite = !!this.route.snapshot.data['invite'];
  /** Prefix of the page's words: `account.reset_…`, `account.invite_…`, `account.signup_…`. */
  protected readonly kind = this.route.snapshot.data['signup'] ? 'signup' : this.invite ? 'invite' : 'reset';
  protected readonly form = inject(FormBuilder).nonNullable.group(
    { password: ['', Validators.required], password2: ['', Validators.required] },
    { validators: samePasswords },
  );
  protected readonly loading = signal(false);
  protected readonly done = signal(false);
  protected readonly errorKey = signal<string | null>(null);

  constructor() {
    useLinkLanguage(this.route, inject(LanguageService));
  }

  protected submit(): void {
    if (this.form.hasError('mismatch')) {
      this.errorKey.set('account.passwords_differ');
      return;
    }
    if (this.form.invalid || this.loading()) return;
    const key = this.route.snapshot.paramMap.get('key') ?? '';
    this.loading.set(true);
    this.errorKey.set(null);
    const setPassword = { key, new_password: this.form.getRawValue().password };
    const call = this.invite
      ? this.api.authInviteAccept({ setPassword })
      : this.api.authPasswordResetConfirm({ setPassword });
    call.subscribe({
        next: () => {
          this.loading.set(false);
          this.done.set(true);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.errorKey.set(accountErrorKey(err));
        },
      });
  }
}
