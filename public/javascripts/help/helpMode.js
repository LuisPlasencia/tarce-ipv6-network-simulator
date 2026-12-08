import { TermMatcher } from './termMatcher.js';
import { TermAnnotator } from './termAnnotator.js';
import { HelpTooltip } from './helpTooltip.js';
import { readHelpPreference, writeHelpPreference } from './helpPreference.js';

// "Mostrar ayuda": underlines the known terms of the page and explains them on hover or tap. Page modules can also
// show explanations for things drawn on canvases (nodes, containers) through showHelp/hideHelp
class HelpMode {
  constructor() {
    this.matcher = new TermMatcher();
    this.listeners = new Set();
    this.isEnabled = false;
    this.tooltip = null;
    this.annotator = null;
  }

  initialize({ toggleInput, root }) {
    this.tooltip = new HelpTooltip();
    this.annotator = new TermAnnotator({ root, matcher: this.matcher });
    this.toggleInput = toggleInput;
    toggleInput.addEventListener('change', () => {
      writeHelpPreference(toggleInput.checked);
      this.setEnabled(toggleInput.checked);
    });
    this.bindTermEvents(root);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        this.tooltip.hide();
      }
    });
    this.setEnabled(readHelpPreference());
  }

  bindTermEvents(root) {
    root.addEventListener('pointerover', (event) => {
      const term = event.target.closest && event.target.closest('.help-term');
      if (term && event.pointerType !== 'touch') {
        this.showEntry(term.dataset.helpId, term.getBoundingClientRect(), true);
      }
    });
    root.addEventListener('pointerout', (event) => {
      if (event.target.closest && event.target.closest('.help-term')) {
        this.tooltip.scheduleHide();
      }
    });
    // A tap (or click) opens the card at once; inside a label it must not toggle the control. Terms inside links,
    // summaries and tabs keep their normal click and are explained on hover only
    root.addEventListener('click', (event) => {
      const term = event.target.closest && event.target.closest('.help-term');
      if (term && term.closest('a, summary, [role="tab"]')) {
        return;
      }
      if (term) {
        event.preventDefault();
        this.showEntry(term.dataset.helpId, term.getBoundingClientRect(), false);
      } else if (!this.tooltip.contains(event.target)) {
        this.tooltip.hide();
      }
    });
  }

  showEntry(entryId, anchor, isDelayed) {
    const entry = this.matcher.getEntryById(entryId);
    if (!entry) {
      return;
    }
    if (isDelayed) {
      this.tooltip.scheduleShow(entry, anchor);
    } else {
      this.tooltip.show(entry, anchor);
    }
  }

  setEnabled(isEnabled) {
    this.isEnabled = isEnabled;
    this.toggleInput.checked = isEnabled;
    document.body.classList.toggle('help-mode', isEnabled);
    if (isEnabled) {
      this.annotator.start();
    } else {
      this.annotator.stop();
      this.tooltip.hide();
    }
    this.listeners.forEach((listener) => listener(isEnabled));
  }

  onChange(listener) {
    this.listeners.add(listener);
  }

  // content as in HelpTooltip.show; position in client coordinates
  showHelp(content, position) {
    if (this.isEnabled && this.tooltip) {
      this.tooltip.scheduleShow(content, position);
    }
  }

  hideHelp() {
    if (this.tooltip) {
      this.tooltip.scheduleHide();
    }
  }
}

export const helpMode = new HelpMode();

const toggleInput = document.getElementById('help-mode-toggle');
const root = document.querySelector('main');
if (toggleInput && root) {
  helpMode.initialize({ toggleInput, root });
}
