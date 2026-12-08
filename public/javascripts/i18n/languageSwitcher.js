import { LANGUAGE } from './language.js';

const LANGUAGE_COOKIE_NAME = 'lang';
const ONE_YEAR_IN_SECONDS = 365 * 24 * 60 * 60;

function storeLanguage(language) {
  document.cookie = `${LANGUAGE_COOKIE_NAME}=${language}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax`;
}

function initializeLanguageSwitcher(switcherElement) {
  if (!switcherElement) {
    return;
  }
  switcherElement.querySelectorAll('[data-language]').forEach((button) => {
    const isCurrent = button.dataset.language === LANGUAGE;
    button.setAttribute('aria-pressed', String(isCurrent));
    button.addEventListener('click', () => {
      if (button.dataset.language === LANGUAGE) {
        return;
      }
      storeLanguage(button.dataset.language);
      window.location.reload();
    });
  });
}

initializeLanguageSwitcher(document.getElementById('language-switcher'));
