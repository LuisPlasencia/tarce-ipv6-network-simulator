import { DOCUMENTS, DOCUMENT_ID_ALIASES } from '../documentation/documentCatalog.js';

// Shows one of the two PDFs in the page viewer; ?doc=concepts opens the guide directly
function initializeDocumentationPage() {
  const viewer = document.getElementById('document-viewer');
  const viewerTitle = document.getElementById('document-viewer-title');
  const cards = [...document.querySelectorAll('.document-card')];

  const showDocument = (documentId) => {
    const documentInfo = DOCUMENTS[documentId];
    if (!documentInfo) {
      return;
    }
    viewer.src = documentInfo.pdfUrl;
    viewer.title = documentInfo.title;
    viewerTitle.textContent = documentInfo.title;
    cards.forEach((card) => card.classList.toggle('is-current', card.dataset.document === documentId));
    const url = new URL(window.location.href);
    url.searchParams.set('doc', documentId);
    window.history.replaceState(null, '', url);
  };

  for (const button of document.querySelectorAll('[data-show-document]')) {
    button.addEventListener('click', () => {
      showDocument(button.dataset.showDocument);
      viewer.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  const requestedParameter = new URLSearchParams(window.location.search).get('doc');
  const requestedDocument = DOCUMENT_ID_ALIASES[requestedParameter] || requestedParameter;
  showDocument(DOCUMENTS[requestedDocument] ? requestedDocument : 'report');
}

initializeDocumentationPage();
