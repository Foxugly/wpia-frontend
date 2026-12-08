import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AuthService as AuthApi, Email } from '../../../api';
import { AuthCardComponent } from '../../../shared/components/auth-card/auth-card.component';
import { TurnstileController } from '../../../shared/turnstile/turnstile';
import { accountErrorKey } from './account-errors';

/** « Mot de passe oublié » : the answer never says whether the account exists. */
@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TranslocoPipe, ButtonModule, InputTextModule, MessageModule, AuthCardComponent],
  templateUrl: './forgot-password.component.html',
  styleUrl: './account.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordComponent implements AfterViewInit, OnDestroy {
  private readonly api = inject(AuthApi);
  protected readonly turnstile = new TurnstileController();
  private readonly captcha = viewChild<ElementRef<HTMLElement>>('captcha');

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly loading = signal(false);
  protected readonly sent = signal(false);
  protected readonly errorKey = signal<string | null>(null);

  ngAfterViewInit(): void {
    this.turnstile.render(this.captcha()?.nativeElement);
  }

  ngOnDestroy(): void {
    this.turnstile.destroy();
  }

  protected submit(): void {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }
    const email: Email = { email: this.form.getRawValue().email };
    if (this.turnstile.enabled) email.turnstile_token = this.turnstile.readToken();
    this.loading.set(true);
    this.errorKey.set(null);
    this.api.authPasswordReset({ email }).subscribe({
      next: () => {
        this.loading.set(false);
        this.sent.set(true);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.errorKey.set(accountErrorKey(err));
        this.turnstile.reset();
      },
    });
  }
}
