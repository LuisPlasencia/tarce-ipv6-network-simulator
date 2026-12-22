import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatInteger } from './blockchainFormat.js';
import { STAGE_STATES, describeJourneyStages } from './journeyStages.js';
import { stageLabel, stageNumber } from './paymentStageLabels.js';
import { PAYMENT_STAGES, PAYMENT_STAGE_ORDER } from '../engine/paymentStages.js';

const STATE_MARKS = { done: '✓', failed: '✕' };
const PULSE_MS = 900;

function createStageButton(stage) {
  const button = createElement('button', 'journey-stage is-waiting');
  button.type = 'button';
  button.dataset.stage = stage;
  button.append(createElement('span', 'journey-mark', String(stageNumber(stage))), createElement('span', 'journey-title', stageLabel(stage)));
  return button;
}

// The user's latest payment told as a journey, from the signature to being buried under enough blocks: a strip
// of seven stages and, under it, the explanation of one of them
export class PaymentJourneyView {
  constructor(containerElement) {
    this.container = containerElement;
    const caption = createElement('div', 'lane-caption');
    this.summary = createElement('span');
    caption.append(createElement('strong', null, tr('Sigue tu pago', 'Follow your payment')), this.summary);
    this.buttonByStage = new Map(PAYMENT_STAGE_ORDER.map((stage) => [stage, createStageButton(stage)]));
    const strip = createElement('div', 'journey-stages');
    strip.append(...this.buttonByStage.values());
    strip.addEventListener('click', (event) => {
      const stage = event.target.closest('.journey-stage')?.dataset.stage;
      if (stage) this.focusStage(stage);
    });
    this.detail = createElement('p', 'journey-text');
    this.detail.setAttribute('aria-live', 'polite');
    const body = createElement('div', 'journey-body');
    body.append(strip, this.detail);
    this.container.replaceChildren(caption, body);
    this.reset();
  }

  reset() {
    this.stages = null;
    this.txid = null;
    this.focusedStage = null;
    this.summary.textContent = tr('aún sin pagos', 'no payments yet');
    for (const [stage, button] of this.buttonByStage) this.updateButton(button, { key: stage, state: STAGE_STATES.WAITING });
    this.renderDetail();
  }

  // A new payment starts by showing its signature, unless the simulation is running and will move on by itself
  render(snapshot, { isRunning }) {
    const ledger = snapshot.ledger;
    const journey = ledger.paymentJourney;
    if (!journey) return;
    if (journey.txid !== this.txid) {
      this.txid = journey.txid;
      this.focusedStage = isRunning ? null : PAYMENT_STAGES.SIGNED;
    }
    const candidateMinerIds = ledger.mining.miners.filter((miner) => miner.includesPayment).map((miner) => miner.peerId);
    this.stages = describeJourneyStages(journey, ledger.coin, candidateMinerIds);
    this.summary.textContent = `${journey.fromTerminalId} → ${journey.toTerminalId}: ${formatInteger(journey.amount)} ${ledger.coin} + ${journey.fee}`;
    for (const stage of this.stages) this.updateButton(this.buttonByStage.get(stage.key), stage);
    this.renderDetail();
  }

  updateButton(button, stage) {
    const wasPending = button.dataset.state && button.dataset.state !== STAGE_STATES.DONE;
    if (button.dataset.state !== stage.state) {
      button.dataset.state = stage.state;
      button.className = `journey-stage is-${stage.state}${wasPending && stage.state === STAGE_STATES.DONE ? ' just-done' : ''}`;
      button.firstChild.textContent = STATE_MARKS[stage.state] || String(stageNumber(stage.key));
    }
    button.lastChild.textContent = stage.title ?? stageLabel(stage.key);
    button.style.setProperty('--stage-progress', stage.state === STAGE_STATES.ACTIVE && stage.progress !== undefined ? `${Math.round(stage.progress * 100)}%` : '0%');
  }

  // The stage the student chose or was just told; otherwise, the one under way
  shownStage() {
    if (!this.stages) return null;
    return this.stages.find((stage) => stage.key === this.focusedStage)
      || this.stages.find((stage) => stage.state === STAGE_STATES.FAILED || stage.state === STAGE_STATES.ACTIVE)
      || this.stages.findLast((stage) => stage.state === STAGE_STATES.DONE);
  }

  renderDetail() {
    const shown = this.shownStage();
    const text = shown
      ? shown.text
      : tr('Pulsa «Enviar un pago» y después «Siguiente etapa» para ver, una a una, las siete etapas hasta que el dinero cambia de manos. En la pestaña «Cartera» eliges quién paga, a quién y cuánto.', 'Press “Send a payment” and then “Next stage” to watch, one by one, the seven stages until the money changes hands. In the “Wallet” tab you choose who pays, whom and how much.');
    if (text !== this.renderedText) {
      this.renderedText = text;
      this.detail.textContent = text;
    }
    for (const [stage, button] of this.buttonByStage) button.setAttribute('aria-pressed', String(stage === shown?.key));
  }

  focusStage(stage) {
    this.focusedStage = stage;
    this.renderDetail();
  }

  // Back to showing the stage under way
  followActiveStage() {
    this.focusStage(null);
  }

  // Lights up the stage that a line of the narrator belongs to
  pulseStage(stage) {
    this.buttonByStage.get(stage)?.animate?.([{ boxShadow: '0 0 0 0 rgba(242, 169, 0, 0.8)' }, { boxShadow: '0 0 0 10px rgba(242, 169, 0, 0)' }], PULSE_MS);
  }
}
