import { ActivatedRoute } from '@angular/router';

import { AVAILABLE_LANGUAGES, LanguageCode } from '../../../core/i18n/available-languages';
import { LanguageService } from '../../../core/i18n/language.service';

/** Switch the UI to the language of a mail link (`/:lang/...`). */
export function useLinkLanguage(route: ActivatedRoute, lang: LanguageService): void {
  const code = route.snapshot.paramMap.get('lang');
  if (AVAILABLE_LANGUAGES.some((l) => l.code === code)) lang.switchLanguage(code as LanguageCode);
}
