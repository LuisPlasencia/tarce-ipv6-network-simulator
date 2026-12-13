import { LANGUAGE } from '../i18n/language.js';
import { DOCUMENTS } from '../documentation/documentCatalog.js';

export const CONCEPT_GUIDE_URL = DOCUMENTS.concepts.pdfUrl;

// Page of the PDF where each chapter of the concepts guide starts (the cover is page 1)
const CHAPTER_START_PAGES_BY_LANGUAGE = {
  es: { 1: 4, 2: 6, 3: 8, 4: 9, 5: 11, 6: 13, 7: 13, 8: 15, 9: 18, 10: 19, 11: 21, 12: 21 },
  en: { 1: 4, 2: 6, 3: 8, 4: 9, 5: 10, 6: 12, 7: 13, 8: 15, 9: 18, 10: 19, 11: 20, 12: 21 }
};

export function buildConceptGuideLink(chapter) {
  const page = CHAPTER_START_PAGES_BY_LANGUAGE[LANGUAGE][chapter];
  return page ? `${CONCEPT_GUIDE_URL}#page=${page}` : CONCEPT_GUIDE_URL;
}
