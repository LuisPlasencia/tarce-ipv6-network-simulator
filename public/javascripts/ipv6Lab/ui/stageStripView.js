import { createElement } from './domElements.js';

export const STAGE_STATES = { WAITING: 'waiting', ACTIVE: 'active', DONE: 'done', BLOCKED: 'blocked', FAILED: 'failed' };

const STATE_MARKS = { [STAGE_STATES.DONE]: '✓', [STAGE_STATES.BLOCKED]: '!', [STAGE_STATES.FAILED]: '✕' };

// A guided journey as a strip of numbered stages and, under it, the explanation of one of them
export class StageStripView {
  constructor(containerElement) {
    this.container = containerElement;
    this.caption = createElement('strong');
    this.summary = createElement('span');
    const captionColumn = createElement('div', 'lane-caption');
    captionColumn.append(this.caption, this.summary);
    this.strip = createElement('div', 'journey-stages');
    this.strip.addEventListener('click', (event) => {
      const stageKey = event.target.closest('.journey-stage')?.dataset.stage;
      if (stageKey) {
        this.focusStage(stageKey);
      }
    });
    this.text = createElement('p', 'journey-text');
    this.text.setAttribute('aria-live', 'polite');
    const body = createElement('div', 'journey-body');
    body.append(this.strip, this.text);
    this.container.replaceChildren(captionColumn, body);
    this.buttonByStage = new Map();
    this.focusedStage = null;
    this.stages = [];
    this.idleText = '';
  }

  // labels: { key, label } of every stage, in order
  configure({ title, labels, idleText }) {
    this.caption.textContent = title;
    this.idleText = idleText;
    this.buttonByStage = new Map(labels.map(({ key, label }, index) => [key, this.createStageButton(key, label, index + 1)]));
    this.strip.style.setProperty('--stage-count', labels.length);
    this.strip.replaceChildren(...this.buttonByStage.values());
    this.render({ summary: '', stages: [] });
  }

  createStageButton(key, label, number) {
    const button = createElement('button', 'journey-stage is-waiting');
    button.type = 'button';
    button.dataset.stage = key;
    button.dataset.number = String(number);
    button.append(createElement('span', 'journey-mark', String(number)), createElement('span', 'journey-title', label));
    return button;
  }

  render({ summary, stages }) {
    this.summary.textContent = summary;
    this.stages = stages;
    for (const [key, button] of this.buttonByStage) {
      this.updateButton(button, stages.find((stage) => stage.key === key) ?? { state: STAGE_STATES.WAITING });
    }
    this.renderText();
  }

  updateButton(button, { state, progress = 0 }) {
    button.className = `journey-stage is-${state}`;
    button.firstChild.textContent = STATE_MARKS[state] ?? button.dataset.number;
    button.style.setProperty('--stage-progress', state === STAGE_STATES.ACTIVE ? `${Math.round(progress * 100)}%` : '0%');
  }

  // The stage the student chose or was just told; otherwise, the one under way
  shownStage() {
    return (
      this.stages.find((stage) => stage.key === this.focusedStage && stage.text) ||
      this.stages.find((stage) => stage.text && stage.state !== STAGE_STATES.DONE && stage.state !== STAGE_STATES.WAITING) ||
      this.stages.findLast((stage) => stage.text)
    );
  }

  renderText() {
    const shown = this.shownStage();
    const text = shown?.text ?? this.idleText;
    if (text !== this.renderedText) {
      this.renderedText = text;
      this.text.textContent = text;
    }
    for (const [key, button] of this.buttonByStage) {
      button.setAttribute('aria-pressed', String(key === shown?.key));
    }
  }

  setIdleText(text) {
    this.idleText = text;
    this.renderText();
  }

  // Null goes back to showing the stage under way
  focusStage(stageKey) {
    this.focusedStage = stageKey;
    this.renderText();
  }
}
