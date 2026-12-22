import { createElement } from './domElements.js';
import { formatDecimal } from './labFormat.js';
import { tr } from '../../i18n/language.js';

const LINES_KEPT = 40;
const BOTTOM_TOLERANCE_PX = 8;

// What each snapshot adds to the story: containers, orchestrator rules and decisions of the agents
function collectLines(snapshot) {
  const followedPodId = snapshot.journey?.podId;
  const clusterLines = snapshot.cluster.recentEvents
    .filter((event) => !event.isSystem)
    .map((event) => ({ key: `cluster:${event.id}`, time: event.time, text: event.text, stage: event.podId && event.podId === followedPodId ? event.stage : null }));
  const ruleLines = snapshot.rules.recentEvents.map((event) => ({ key: `rule:${event.id}`, time: event.time, text: event.text }));
  const agentLines = snapshot.agents.cards.flatMap((card) => [
    { key: `card:${card.id}`, time: card.time, text: `${card.agentLabel}: ${card.observation}` },
    ...(card.appliedAt !== null ? [{ key: `card:${card.id}:action`, time: card.appliedAt, text: `${card.agentLabel}: ${card.action}` }] : []),
    ...(card.result ? [{ key: `card:${card.id}:result`, time: snapshot.time, text: `${card.agentLabel}: ${card.result}` }] : [])
  ]);
  return [...clusterLines, ...ruleLines, ...agentLines];
}

// A running caption of the cluster in plain words. Lines about the followed deployment carry its stage
export class LabNarrator {
  constructor(element, { describeStage, onStageChosen }) {
    this.element = element;
    this.describeStage = describeStage;
    // Follows new lines unless the reader has scrolled up; while hidden (floating thumbnail) it keeps following
    this.followsLatest = true;
    element.addEventListener('scroll', () => {
      if (element.clientHeight > 0) {
        this.followsLatest = element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_TOLERANCE_PX;
      }
    });
    element.addEventListener('click', (event) => {
      const stage = event.target.closest('.narrator-stage')?.dataset.stage;
      if (stage) {
        onStageChosen(stage);
      }
    });
    this.reset();
  }

  reset() {
    this.toldKeys = new Set();
    this.followsLatest = true;
    this.element.replaceChildren(createElement('p', 'narrator-placeholder', tr('Aquí se cuenta lo que va pasando en el clúster.', 'What happens in the cluster is told here.')));
    this.isEmpty = true;
  }

  update(snapshot) {
    const newLines = collectLines(snapshot)
      .filter((line) => !this.toldKeys.has(line.key))
      .sort((first, second) => first.time - second.time);
    for (const line of newLines) {
      this.toldKeys.add(line.key);
    }
    this.append(newLines);
  }

  // A remark of the page itself, without a time of its own
  tellNote(text, stage = null) {
    this.append([{ time: null, text, stage }]);
  }

  append(lines) {
    if (lines.length === 0) {
      return;
    }
    if (this.isEmpty) {
      this.element.replaceChildren();
      this.isEmpty = false;
    }
    this.element.lastElementChild?.classList.remove('is-latest');
    this.element.append(...lines.map((line) => this.createLine(line)));
    this.element.lastElementChild.classList.add('is-latest');
    while (this.element.childElementCount > LINES_KEPT) {
      this.element.firstElementChild.remove();
    }
    if (this.followsLatest) {
      this.element.scrollTop = this.element.scrollHeight;
    }
  }

  createLine({ time, text, stage }) {
    const line = createElement('p', 'narrator-line');
    line.append(createElement('span', 'narrator-time', time === null ? '' : `${formatDecimal(time)} s`), this.createStageTag(stage), createElement('span', 'narrator-text', text));
    return line;
  }

  createStageTag(stage) {
    if (!stage) {
      return createElement('span');
    }
    const tag = createElement('button', 'narrator-stage', this.describeStage(stage));
    tag.type = 'button';
    tag.dataset.stage = stage;
    return tag;
  }
}
