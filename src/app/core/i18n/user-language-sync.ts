import { Injectable, effect, inject, untracked } from '@angular/core';

import { AuthService as AuthApi, UiLanguageEnum } from '../../api';
import { AuthService } from '../auth/auth.service';
import { AVAILABLE_LANGUAGES, LanguageCode } from './available-languages';
import { LanguageService } from './language.service';

/**
 * Keeps the UI language and the profile's `ui_language` together: a sign-in
 * applies the user's language; a change made while signed in is saved (it also
 * picks the language of the account mails).
 */
@Injectable({ providedIn: 'root' })
export class UserLanguageSync {
  private readonly auth = inject(AuthService);
  private readonly api = inject(AuthApi);
  private readonly lang = inject(LanguageService);

  constructor() {
    effect(() => {
      const code = this.auth.user()?.ui_language;
      if (code && AVAILABLE_LANGUAGES.some((l) => l.code === code)) {
        untracked(() => this.lang.switchLanguage(code as LanguageCode));
      }
    });
  }

  choose(code: LanguageCode): void {
    this.lang.switchLanguage(code);
    if (this.auth.isAuthenticated()) {
      this.api.authMeUpdate({ patchedUser: { ui_language: code as UiLanguageEnum } }).subscribe({ error: () => undefined });
    }
  }
}
