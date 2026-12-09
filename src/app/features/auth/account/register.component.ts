import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AuthService as AuthApi, Register, UiLanguageEnum } from '../../../api';
import { LanguageService } from '../../../core/i18n/language.service';
import { AuthCardComponent } from '../../../shared/components/auth-card/auth-card.component';
import { TurnstileController } from '../../../shared/turnstile/turnstile';
import { accountErrorKey } from './account-errors';

/**
 * « Créer un compte » : only the address. The mailed link (`/:lang/signup/:key`)
 * confirms it and sets the password. The answer never says whether it exists.
 */
@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TranslocoPipe, ButtonModule, InputTextModule, MessageModule, AuthCardComponent],
  templateUrl: './register.component.html',
  styleUrl: './account.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterComponent implements AfterViewInit, OnDestroy {
  private readonly api = inject(AuthApi);
  private readonly language = inject(LanguageService);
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
    // The mails come in the language the page is read in.
    const register: Register = {
      email: this.form.getRawValue().email,
      ui_language: this.language.activeLang() as UiLanguageEnum,
    };
    if (this.turnstile.enabled) register.turnstile_token = this.turnstile.readToken();
    this.loading.set(true);
    this.errorKey.set(null);
    this.api.authRegister({ register }).subscribe({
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
