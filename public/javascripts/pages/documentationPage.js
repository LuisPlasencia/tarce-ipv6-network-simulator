const DOCUMENTS = {
  memoria: { title: 'Memoria del proyecto', url: '/docs/Memoria_TARCE.pdf' },
  conceptos: { title: 'Conceptos tecnológicos', url: '/docs/Conceptos_TARCE.pdf' }
};

// Shows one of the two PDFs in the page viewer; ?doc=conceptos opens the guide directly
function initializeDocumentationPage() {
  const viewer = document.getElementById('document-viewer');
  const viewerTitle = document.getElementById('document-viewer-title');
  const cards = [...document.querySelectorAll('.document-card')];

  const showDocument = (documentId) => {
    const documentInfo = DOCUMENTS[documentId];
    if (!documentInfo) {
      return;
    }
    viewer.src = documentInfo.url;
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
  const requestedDocument = new URLSearchParams(window.location.search).get('doc');
  showDocument(DOCUMENTS[requestedDocument] ? requestedDocument : 'memoria');
}

initializeDocumentationPage();
