const TERM_CLASS = 'help-term';
const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'BUTTON', 'CANVAS', 'SVG', 'NOSCRIPT', 'TITLE']);

// Underlines the glossary terms found in the text of a page region. Panels re-render many times per second, so a
// MutationObserver annotates new text as it appears; the work is grouped into one pass per animation frame
export class TermAnnotator {
  constructor({ root, matcher }) {
    this.root = root;
    this.matcher = matcher;
    this.isActive = false;
    this.pendingNodes = new Set();
    this.frameRequest = null;
    this.observer = new MutationObserver((records) => this.handleMutations(records));
  }

  start() {
    if (this.isActive) {
      return;
    }
    this.isActive = true;
    this.annotateSubtree(this.root);
    this.observer.observe(this.root, { childList: true, subtree: true, characterData: true });
  }

  stop() {
    if (!this.isActive) {
      return;
    }
    this.isActive = false;
    this.observer.disconnect();
    this.pendingNodes.clear();
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = null;
    for (const term of [...this.root.querySelectorAll(`.${TERM_CLASS}`)]) {
      const parent = term.parentNode;
      term.replaceWith(document.createTextNode(term.textContent));
      parent.normalize();
    }
  }

  handleMutations(records) {
    for (const record of records) {
      if (record.type === 'characterData') {
        this.pendingNodes.add(record.target);
      }
      for (const node of record.addedNodes) {
        this.pendingNodes.add(node);
      }
    }
    if (!this.frameRequest && this.pendingNodes.size > 0) {
      this.frameRequest = requestAnimationFrame(() => this.flush());
    }
  }

  flush() {
    this.frameRequest = null;
    const nodes = [...this.pendingNodes];
    this.pendingNodes.clear();
    for (const node of nodes) {
      if (node.isConnected) {
        this.annotateSubtree(node);
      }
    }
    // Our own wrapping produces mutations that need no further work
    this.observer.takeRecords();
  }

  isSkipped(element) {
    for (let current = element; current && current !== this.root.parentNode; current = current.parentElement) {
      if (SKIPPED_TAGS.has(current.tagName.toUpperCase()) || current.classList.contains(TERM_CLASS) || current.hasAttribute('data-help-skip') || current.isContentEditable) {
        return true;
      }
    }
    return false;
  }

  annotateSubtree(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.parentElement && !this.isSkipped(node.parentElement)) {
        this.annotateTextNode(node);
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || this.isSkipped(node)) {
      return;
    }
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode: (textNode) => (textNode.parentElement && !this.isSkipped(textNode.parentElement) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT)
    });
    const textNodes = [];
    while (walker.nextNode()) {
      textNodes.push(walker.currentNode);
    }
    textNodes.forEach((textNode) => this.annotateTextNode(textNode));
  }

  annotateTextNode(textNode) {
    const text = textNode.nodeValue;
    if (!text || text.trim().length < 2) {
      return;
    }
    const matches = this.matcher.findMatches(text);
    if (matches.length === 0) {
      return;
    }
    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    for (const match of matches) {
      if (match.index > lastIndex) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const term = document.createElement('abbr');
      term.className = TERM_CLASS;
      term.dataset.helpId = match.entry.id;
      term.textContent = match.term;
      fragment.appendChild(term);
      lastIndex = match.index + match.term.length;
    }
    if (lastIndex < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    textNode.replaceWith(fragment);
  }
}
