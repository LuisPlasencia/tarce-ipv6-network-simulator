const SUPPORTED_LANGUAGES = ['en', 'es'];
const DEFAULT_LANGUAGE = 'en';

// Pages carry the language in <html lang>; Web Workers receive it as the ?lang= query of their script URL
function detectLanguage() {
  let requestedLanguage = null;
  if (typeof document !== 'undefined' && document.documentElement) {
    requestedLanguage = document.documentElement.lang;
  } else if (typeof self !== 'undefined' && self.location) {
    requestedLanguage = new URLSearchParams(self.location.search).get('lang');
  }
  return SUPPORTED_LANGUAGES.includes(requestedLanguage) ? requestedLanguage : DEFAULT_LANGUAGE;
}

export const LANGUAGE = detectLanguage();

// Changing the language reloads the page, so texts can be resolved once when a module loads
export function tr(spanishText, englishText) {
  return LANGUAGE === 'es' ? spanishText : englishText;
}

export function localeTag() {
  return LANGUAGE === 'es' ? 'es-ES' : 'en-GB';
}

export function withLanguageQuery(workerUrl) {
  const urlWithLanguage = new URL(workerUrl);
  urlWithLanguage.searchParams.set('lang', LANGUAGE);
  return urlWithLanguage;
}

export const DECIMAL_SEPARATOR = tr(',', '.');
