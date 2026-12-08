import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { CheckboxModule } from '@openng/optimus-ui/checkbox';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';
import { PasswordModule } from '@openng/optimus-ui/password';
import { AuthCardComponent } from '../../../shared/components/auth-card/auth-card.component';
import { AuthService } from '../../../core/auth/auth.service';
import { LOGIN_REASON_KEYS, LoginReason, loginErrorKey, safeReturnUrl } from '../auth-flow';

/**
 * Login card (auth-card, email, p-password, remember-me + forgot link, emerald
 * submit, « Créer un compte » below). No magic link in phase 1: owners and
 * moderators need TOTP anyway (documented deviation). Members hand off to /mfa
 * (AuthService.pendingMfa) with `returnUrl`; players are signed in directly.
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslocoPipe,
    ButtonModule,
    CheckboxModule,
    InputTextModule,
    MessageModule,
    PasswordModule,
    AuthCardComponent,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
    rememberMe: [true],
  });

  protected readonly loading = signal(false);
  private readonly failure = signal<string | null>(null);

  /** Failure of the last attempt, else the notice handed back by the MFA page. */
  protected readonly errorKey = computed(() => {
    const failure = this.failure();
    if (failure) return failure;
    const reason = this.route.snapshot.queryParamMap.get('reason');
    return reason !== null && Object.hasOwn(LOGIN_REASON_KEYS, reason)
      ? LOGIN_REASON_KEYS[reason as LoginReason]
      : null;
  });

  protected submit(): void {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password, rememberMe } = this.form.getRawValue();
    this.failure.set(null);
    this.loading.set(true);
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    this.auth.login(email, password, rememberMe).subscribe({
      next: (step) =>
        void (step.kind === 'signed_in'
          ? this.router.navigateByUrl(returnUrl ? safeReturnUrl(returnUrl) : '/chat')
          : this.router.navigate(['/mfa'], { queryParams: returnUrl ? { returnUrl } : undefined })),
      error: (err: unknown) => {
        this.loading.set(false);
        this.failure.set(loginErrorKey(err));
      },
    });
  }
}
