export interface AvailableLanguage {
  code: 'fr' | 'nl' | 'en' | 'it' | 'es';
  nativeName: string;
}

/** The fleet standard's five UI languages (answers are always in French). */
export const AVAILABLE_LANGUAGES: AvailableLanguage[] = [
  { code: 'fr', nativeName: 'Français' },
  { code: 'nl', nativeName: 'Nederlands' },
  { code: 'en', nativeName: 'English' },
  { code: 'it', nativeName: 'Italiano' },
  { code: 'es', nativeName: 'Español' },
];

export type LanguageCode = AvailableLanguage['code'];
