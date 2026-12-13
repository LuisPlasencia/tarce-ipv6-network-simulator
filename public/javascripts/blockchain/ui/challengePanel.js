import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';

// The level's small tasks; each one ticks itself off when its check passes and stays done
export class ChallengePanel {
  constructor(containerElement) {
    this.container = containerElement;
  }

  reset(challenges) {
    this.challenges = challenges || [];
    this.actions = new Set();
    this.memory = {};
    this.doneIds = new Set();
    this.container.hidden = this.challenges.length === 0;
    this.render();
  }

  recordAction(action, snapshot) {
    this.actions.add(action);
    if (action === 'fail') this.memory.failAt = snapshot?.time ?? 0;
    if (action === 'join') this.memory.joinAt = snapshot?.time ?? 0;
  }

  update(snapshot) {
    if (this.memory.initialDifficulty === undefined && snapshot.ledger?.mining) {
      this.memory.initialDifficulty = snapshot.ledger.mining.difficulty.difficulty;
    }
    let hasChanged = false;
    for (const challenge of this.challenges) {
      if (!this.doneIds.has(challenge.id) && challenge.isDone({ snapshot, actions: this.actions, memory: this.memory })) {
        this.doneIds.add(challenge.id);
        hasChanged = true;
      }
    }
    if (hasChanged) this.render(true);
  }

  render(isAnimated = false) {
    if (this.challenges.length === 0) return;
    const heading = createElement('h2', 'challenges-title', tr(`Retos del nivel · ${this.doneIds.size}/${this.challenges.length}`, `Level challenges · ${this.doneIds.size}/${this.challenges.length}`));
    const list = createElement('ul', 'challenge-list');
    for (const challenge of this.challenges) {
      const isDone = this.doneIds.has(challenge.id);
      const item = createElement('li', `challenge-item${isDone ? ' is-done' : ''}`);
      item.append(createElement('span', 'challenge-mark', isDone ? '✓' : ''), createElement('span', 'challenge-text', challenge.text));
      list.appendChild(item);
    }
    this.container.replaceChildren(heading, list);
    this.container.classList.toggle('is-complete', this.doneIds.size === this.challenges.length);
    if (isAnimated) {
      this.container.classList.remove('just-updated');
      void this.container.offsetWidth;
      this.container.classList.add('just-updated');
    }
  }
}
