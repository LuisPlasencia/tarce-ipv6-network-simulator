import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatSimulatedTime } from './blockchainFormat.js';
import { describeEvent, describeMessage } from './messageNarration.js';

const EVENTS_TOLD_PER_SNAPSHOT = 3;
const LINES_KEPT = 40;
const BOTTOM_TOLERANCE_PX = 8;

// A running caption of what just happened, in plain words; with "Step" it explains each message
export class NarratorView {
  constructor(element) {
    this.element = element;
    // Follows new lines unless the reader has scrolled up; while hidden (floating thumbnail) it keeps following
    this.followsLatest = true;
    element.addEventListener('scroll', () => {
      if (element.clientHeight === 0) return;
      this.followsLatest = element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_TOLERANCE_PX;
    });
    this.reset();
  }

  reset() {
    this.lines = [];
    this.lastEventTime = -Infinity;
    this.followsLatest = true;
    this.render();
  }

  addLine(time, text, kind) {
    this.lines.push({ time, text, kind });
    this.lines = this.lines.slice(-LINES_KEPT);
  }

  // Events of the latest snapshot that have not been told yet
  showEvents(events) {
    const fresh = events.filter((event) => event.time > this.lastEventTime);
    if (fresh.length === 0) return;
    this.lastEventTime = fresh[fresh.length - 1].time;
    for (const event of fresh.slice(-EVENTS_TOLD_PER_SNAPSHOT)) {
      this.addLine(event.time, describeEvent(event), 'event');
    }
    this.render();
  }

  showStep(stepMessages, stepEvents) {
    for (const event of stepEvents) {
      this.addLine(event.time, describeEvent(event), 'event');
      this.lastEventTime = Math.max(this.lastEventTime, event.time);
    }
    for (const entry of stepMessages) {
      this.addLine(entry.time, describeMessage(entry), 'message');
    }
    if (stepMessages.length === 0 && stepEvents.length === 0) {
      this.addLine(null, tr('No ha pasado nada visible en 30 s simulados.', 'Nothing visible happened in 30 simulated seconds.'), 'event');
    }
    this.render();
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
      item.appendChild(createElement('span', 'narrator-text', line.text));
      return item;
    }));
    if (this.followsLatest) {
      this.element.scrollTop = this.element.scrollHeight;
    }
  }
}
