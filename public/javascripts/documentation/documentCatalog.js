import { tr } from '../i18n/language.js';

// Each document has a Spanish and an English edition; the current language picks the files
export const DOCUMENTS = {
  report: {
    title: tr('Memoria del proyecto', 'Project report'),
    pdfUrl: tr('/docs/Memoria_TARCE.pdf', '/docs/Report_TARCE.pdf'),
    wordUrl: tr('/docs/Memoria_TARCE.docx', '/docs/Report_TARCE.docx')
  },
  concepts: {
    title: tr('Conceptos tecnológicos', 'Technology concepts'),
    pdfUrl: tr('/docs/Conceptos_TARCE.pdf', '/docs/Concepts_TARCE.pdf'),
    wordUrl: tr('/docs/Conceptos_TARCE.docx', '/docs/Concepts_TARCE.docx')
  }
};

// Links shared before the English edition used the Spanish document ids
export const DOCUMENT_ID_ALIASES = { memoria: 'report', conceptos: 'concepts' };
