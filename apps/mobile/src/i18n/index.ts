import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Language } from '@pgos/shared';
import en from './en';
import hi from './hi';

export const resources = { en: { translation: en }, hi: { translation: hi } } as const;

/**
 * Hindi is fully translated (hi.ts) but hidden for now: the UI runs in English
 * only. Flip this to bring back the language pickers and Hindi UI.
 */
export const HINDI_ENABLED = false;

/** Device language if Hindi, else English, until the user picks one at sign-up (FSD §3 Language). */
export function deviceLanguage(): Language {
  if (!HINDI_ENABLED) return 'en';
  const code = getLocales()[0]?.languageCode;
  return code === 'hi' ? 'hi' : 'en';
}

void i18n.use(initReactI18next).init({
  resources,
  lng: deviceLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export function setLanguage(language: Language): void {
  void i18n.changeLanguage(HINDI_ENABLED ? language : 'en');
}

export default i18n;
