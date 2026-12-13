import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatSimulatedTime } from './blockchainFormat.js';
import { describeEvent, describeMessage } from './messageNarration.js';

const LINES_SHOWN = 3;

// A running caption of what just happened, in plain words; with "Step" it explains each message
export class NarratorView {
  constructor(element) {
    this.element = element;
    this.reset();
  }

  reset() {
    this.lines = [];
    this.lastEventTime = -Infinity;
    this.render();
  }

  addLine(time, text, kind) {
    this.lines.push({ time, text, kind });
    this.lines = this.lines.slice(-LINES_SHOWN);
  }

  // Events of the latest snapshot that have not been told yet
  showEvents(events) {
    const fresh = events.filter((event) => event.time > this.lastEventTime);
    if (fresh.length === 0) return;
    this.lastEventTime = fresh[fresh.length - 1].time;
    for (const event of fresh.slice(-LINES_SHOWN)) {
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
      if (line.time !== null) item.appendChild(createElement('span', 'narrator-time', formatSimulatedTime(line.time)));
      item.appendChild(document.createTextNode(line.text));
      return item;
    }));
  }
}
