import { createElement } from './domElements.js';
import { formatAmount } from './labFormat.js';
import { tr } from '../../i18n/language.js';

const RESULT_MARKS = { verified: '✓', 'rolled-back': '↩', 'not-improved': '–' };
const DECISIONS_SHOWN = 6;

// What the agents have already decided, newest first: whether each decision stayed and what it changed
export class DecisionHistory {
  constructor(containerElement) {
    this.container = containerElement;
    this.list = createElement('ul', 'decision-list');
    this.container.replaceChildren(createElement('h2', 'builder-title', tr('Lo que llevan decidido', 'What they have decided so far')), this.list);
  }

  render(cards) {
    const settledCards = cards.filter((card) => RESULT_MARKS[card.status] && card.metric).slice(-DECISIONS_SHOWN).reverse();
    this.container.hidden = settledCards.length === 0;
    this.list.replaceChildren(
      ...settledCards.map((card) => {
        const { label, unit, before, now } = card.metric;
        const item = createElement('li', `decision-item is-${card.status}`);
        item.append(createElement('span', 'decision-mark', RESULT_MARKS[card.status]), createElement('span', null, label), createElement('strong', null, before === null || now === null ? '—' : `${formatAmount(before)} → ${formatAmount(now)} ${unit}`));
        item.title = card.action;
        return item;
      })
    );
  }
}
