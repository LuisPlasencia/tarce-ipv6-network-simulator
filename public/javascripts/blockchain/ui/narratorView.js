import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatSimulatedTime } from './blockchainFormat.js';
import { describeEvent, describeMessage } from './messageNarration.js';
import { stageLabel, stageNumber } from './paymentStageLabels.js';
import { MESSAGE_FLOWS } from '../engine/messageFilter.js';

const LINES_KEPT = 40;
const BOTTOM_TOLERANCE_PX = 8;
const FLOW_LABELS = { [MESSAGE_FLOWS.OUT]: tr('sale', 'out'), [MESSAGE_FLOWS.IN]: tr('entra', 'in') };

// A running caption of what just happened, in plain words; with "Step" it explains each message. Lines about
// the user's payment carry the number of the stage they belong to
export class NarratorView {
  constructor(element, { onStageChosen = () => {}, onStageTold = () => {} } = {}) {
    this.element = element;
    this.onStageTold = onStageTold;
    // Follows new lines unless the reader has scrolled up; while hidden (floating thumbnail) it keeps following
    this.followsLatest = true;
    element.addEventListener('scroll', () => {
      if (element.clientHeight === 0) return;
      this.followsLatest = element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_TOLERANCE_PX;
    });
    element.addEventListener('click', (event) => {
      const stage = event.target.closest('.narrator-stage')?.dataset.stage;
      if (stage) onStageChosen(stage);
    });
    this.reset();
  }

  reset() {
    this.lines = [];
    this.followsLatest = true;
    this.render();
  }

  addLine(line) {
    this.lines.push(line);
    this.lines = this.lines.slice(-LINES_KEPT);
    if (line.stage) this.onStageTold(line.stage);
  }

  // Messages and events in the order in which they happened
  tell({ messages, events }) {
    const lines = [
      ...events.map((event) => ({ time: event.time, text: describeEvent(event), kind: 'event', stage: event.paymentStage })),
      ...messages.map((message) => ({ time: message.time, text: describeMessage(message), kind: 'message', stage: message.paymentStage, flow: message.flow }))
    ].sort((first, second) => first.time - second.time);
    if (lines.length === 0) return;
    for (const line of lines) this.addLine(line);
    this.render();
  }

  // A remark of the page itself, without a time of its own
  tellNote(text, stage = null) {
    this.addLine({ time: null, text, kind: 'event', stage });
    this.render();
  }

  createTag(line) {
    if (line.flow) return createElement('span', `narrator-flow is-${line.flow}`, FLOW_LABELS[line.flow]);
    if (!line.stage) return createElement('span');
    const tag = createElement('button', 'narrator-stage', `${stageNumber(line.stage)} ${stageLabel(line.stage)}`);
    tag.type = 'button';
    tag.dataset.stage = line.stage;
    return tag;
  }

  render() {
    if (this.lines.length === 0) {
      this.element.replaceChildren(createElement('p', 'narrator-placeholder', tr(
        'Aquí se cuenta lo que va pasando. Pulsa «Paso» para avanzar mensaje a mensaje.',
        'What is happening is told here. Press “Step” to advance message by message.'
      )));
      return;
    }
    this.element.replaceChildren(...this.lines.map((line, index) => {
      const item = createElement('p', `narrator-line narrator-${line.kind}${index === this.lines.length - 1 ? ' is-latest' : ''}`);
      item.appendChild(createElement('span', 'narrator-time', line.time === null ? '' : formatSimulatedTime(line.time)));
      item.appendChild(this.createTag(line));
      item.appendChild(createElement('span', 'narrator-text', line.text));
      return item;
    }));
    if (this.followsLatest) {
      this.element.scrollTop = this.element.scrollHeight;
    }
  }
}
