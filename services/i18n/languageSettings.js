var SUPPORTED_LANGUAGES = ['en', 'es'];
var DEFAULT_LANGUAGE = 'en';
var LANGUAGE_COOKIE_NAME = 'lang';

function normalizeLanguage(requestedLanguage) {
  return SUPPORTED_LANGUAGES.indexOf(requestedLanguage) >= 0 ? requestedLanguage : DEFAULT_LANGUAGE;
}

function getRequestLanguage(req) {
  return normalizeLanguage(req.cookies && req.cookies[LANGUAGE_COOKIE_NAME]);
}

// Picks the text for the language; the Spanish text goes first because it is the original wording
function createTranslator(language) {
  return function translate(spanishText, englishText) {
    return language === 'es' ? spanishText : englishText;
  };
}

module.exports = {
  SUPPORTED_LANGUAGES: SUPPORTED_LANGUAGES,
  DEFAULT_LANGUAGE: DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE_NAME: LANGUAGE_COOKIE_NAME,
  normalizeLanguage: normalizeLanguage,
  getRequestLanguage: getRequestLanguage,
  createTranslator: createTranslator
};
