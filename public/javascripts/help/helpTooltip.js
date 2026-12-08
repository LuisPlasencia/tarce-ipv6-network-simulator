import { buildConceptGuideLink } from './conceptGuide.js';
import { tr } from '../i18n/language.js';

const SHOW_DELAY_MS = 120;
const HIDE_DELAY_MS = 250;
const POINTER_GAP_PX = 12;

// One floating card for the whole page. It stays open while the pointer is on the term or on the card itself,
// so the link to the guide can be clicked
export class HelpTooltip {
  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'help-tooltip';
    this.element.setAttribute('role', 'tooltip');
    this.element.dataset.helpSkip = '';
    this.element.hidden = true;
    document.body.appendChild(this.element);
    this.showTimer = null;
    this.hideTimer = null;
    this.element.addEventListener('pointerenter', () => clearTimeout(this.hideTimer));
    this.element.addEventListener('pointerleave', () => this.scheduleHide());
    window.addEventListener('scroll', () => this.hide(), { passive: true });
  }

  // content: { title, fullName, explanation, details?, chapter? }
  scheduleShow(content, anchor) {
    clearTimeout(this.hideTimer);
    clearTimeout(this.showTimer);
    this.showTimer = setTimeout(() => this.show(content, anchor), SHOW_DELAY_MS);
  }

  scheduleHide() {
    clearTimeout(this.showTimer);
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.hide(), HIDE_DELAY_MS);
  }

  show(content, anchor) {
    clearTimeout(this.hideTimer);
    const title = document.createElement('strong');
    title.className = 'help-tooltip-title';
    title.textContent = content.title;
    const children = [title];
    if (content.fullName) {
      const fullName = document.createElement('span');
      fullName.className = 'help-tooltip-name';
      fullName.textContent = content.fullName;
      children.push(fullName);
    }
    const explanation = document.createElement('p');
    explanation.textContent = content.explanation;
    children.push(explanation);
    for (const detail of content.details || []) {
      const line = document.createElement('p');
      line.className = 'help-tooltip-detail';
      line.textContent = detail;
      children.push(line);
    }
    if (content.chapter) {
      const link = document.createElement('a');
      link.href = buildConceptGuideLink(content.chapter);
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = tr(`Más en la guía de conceptos (capítulo ${content.chapter})`, `More in the concepts guide (chapter ${content.chapter})`);
      children.push(link);
    }
    this.element.replaceChildren(...children);
    // In full screen only the full-screen element is visible, so the card has to live inside it
    const host = document.fullscreenElement || document.body;
    if (this.element.parentNode !== host) {
      host.appendChild(this.element);
    }
    this.element.hidden = false;
    this.place(anchor);
  }

  // anchor is either a DOMRect (a term) or a { x, y } pointer position in client coordinates
  place(anchor) {
    const box = this.element.getBoundingClientRect();
    const isRect = anchor.width !== undefined;
    let left = isRect ? anchor.left : anchor.x + POINTER_GAP_PX;
    let top = isRect ? anchor.bottom + 6 : anchor.y + POINTER_GAP_PX;
    if (left + box.width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - box.width - 8);
    }
    if (top + box.height > window.innerHeight - 8) {
      top = Math.max(8, (isRect ? anchor.top : anchor.y) - box.height - 6);
    }
    this.element.style.left = `${left}px`;
    this.element.style.top = `${top}px`;
  }

  hide() {
    clearTimeout(this.showTimer);
    this.element.hidden = true;
  }

  contains(node) {
    return this.element.contains(node);
  }
}
