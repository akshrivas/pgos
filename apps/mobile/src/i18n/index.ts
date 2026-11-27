import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Language } from '@pgos/shared';
import en from './en';
import hi from './hi';

export const resources = { en: { translation: en }, hi: { translation: hi } } as const;

/** Device language if Hindi, else English, until the user picks one at sign-up (FSD §3 Language). */
export function deviceLanguage(): Language {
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
  void i18n.changeLanguage(language);
}

export default i18n;
