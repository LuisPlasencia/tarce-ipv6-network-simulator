import { createElement } from './domElements.js';
import { formatAmount } from './labFormat.js';
import { tr } from '../../i18n/language.js';

const NOTICEABLE_CHANGE = 0.05;

function createRow(label) {
  const row = createElement('div', 'impact-row');
  const track = createElement('span', 'impact-track');
  track.appendChild(createElement('span', 'impact-fill'));
  row.append(createElement('span', 'impact-moment', label), track, createElement('strong', 'impact-value'));
  return row;
}

// One number before and after a change, so that its effect is seen at a glance
export class ImpactCard {
  constructor(containerElement) {
    this.container = containerElement;
    this.title = createElement('h2', 'builder-title');
    this.referenceRow = createRow('');
    this.nowRow = createRow(tr('Ahora', 'Now'));
    this.container.replaceChildren(this.title, this.referenceRow, this.nowRow);
  }

  // impact: { label, unit, before, now, isLowerBetter, referenceLabel } or null when there is nothing to compare
  render(impact) {
    this.container.hidden = !impact || impact.now === null;
    if (this.container.hidden) {
      return;
    }
    const { label, unit, isLowerBetter, now, referenceLabel = tr('Antes', 'Before') } = impact;
    const before = impact.before ?? now;
    const change = isLowerBetter ? before - now : now - before;
    const scale = unit === '%' ? 100 : Math.max(before, now, Number.EPSILON);
    this.title.textContent = label;
    this.referenceRow.firstChild.textContent = referenceLabel;
    this.renderRow(this.referenceRow, before, unit, scale);
    this.renderRow(this.nowRow, now, unit, scale);
    this.nowRow.classList.toggle('is-better', change > NOTICEABLE_CHANGE);
    this.nowRow.classList.toggle('is-worse', change < -NOTICEABLE_CHANGE);
  }

  renderRow(row, value, unit, scale) {
    row.querySelector('.impact-fill').style.width = `${Math.min(100, (100 * value) / scale)}%`;
    row.querySelector('.impact-value').textContent = `${formatAmount(value)} ${unit}`;
  }
}
