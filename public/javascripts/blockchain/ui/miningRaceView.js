import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatInteger, formatPercent } from './blockchainFormat.js';
import { syncKeyedChildren } from './keyedList.js';

const RESULT_SHOWN_MS = 4000;

function createLane() {
  const lane = createElement('li', 'race-lane');
  const track = createElement('span', 'race-track');
  track.append(createElement('span', 'race-track-fill'), createElement('span', 'race-track-label'));
  lane.append(createElement('span', 'race-miner'), track, createElement('span', 'race-chance'));
  return lane;
}

// All the miners trying to seal the same block at once: how many hashes each has tried, how likely it is to win
// and who has just won. The bars count attempts, not progress: every attempt has the same tiny chance
export class MiningRaceView {
  constructor(containerElement, { minerPalette }) {
    this.minerPalette = minerPalette;
    this.title = createElement('h3', 'builder-title');
    this.list = createElement('ul', 'race-lanes');
    this.note = createElement('p', 'panel-hint');
    containerElement.replaceChildren(this.title, this.list, this.note);
    this.reset();
  }

  reset() {
    this.raceHeight = null;
    this.result = null;
    this.list.replaceChildren();
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    this.updateResult(ledger);
    const { miners, networkHashrate } = ledger.mining;
    const averageAttempts = ledger.mining.difficulty.difficulty;
    const result = this.result && performance.now() - this.result.since < RESULT_SHOWN_MS ? this.result : null;
    this.title.textContent = result
      ? tr(`¡${result.winnerPeerId} ha encontrado el bloque #${result.height}!`, `${result.winnerPeerId} has found block #${result.height}!`)
      : tr(`Carrera por el bloque #${this.raceHeight}`, `Race for block #${this.raceHeight}`);
    syncKeyedChildren(this.list, miners, {
      keyOf: (miner) => miner.peerId,
      create: createLane,
      update: (lane, miner) => {
        lane.style.setProperty('--miner-color', this.minerPalette.colorOf(miner.peerId));
        lane.classList.toggle('is-idle', !miner.isActive);
        lane.classList.toggle('is-winner', result?.winnerPeerId === miner.peerId);
        lane.classList.toggle('is-beaten', Boolean(result) && miner.isActive && !miner.isSecret && result.winnerPeerId !== miner.peerId);
        lane.classList.toggle('has-payment', miner.includesPayment && !result);
        const [name, track, chance] = lane.children;
        name.textContent = miner.isObserved ? `${miner.peerId} ★` : miner.peerId;
        name.title = miner.isAttacker ? tr('Atacante', 'Attacker') : '';
        track.firstChild.style.width = `${Math.min(100, ((miner.attempts || 0) / averageAttempts) * 100).toFixed(1)}%`;
        track.lastChild.textContent = this.describeLane(miner, result, ledger.coin);
        chance.textContent = miner.isActive ? formatPercent(miner.hashrate / networkHashrate) : '—';
        chance.title = tr('Probabilidad de ganar este bloque: su parte del hash rate total', 'Chance of winning this block: its share of the total hash rate');
      }
    });
    const totalAttempts = miners.reduce((total, miner) => total + (miner.attempts || 0), 0);
    if (result) {
      this.note.textContent = tr('Los intentos ya hechos no sirven para el siguiente bloque: todos empiezan de cero.', 'The attempts already made are useless for the next block: everyone starts from zero.');
      return;
    }
    this.note.textContent = tr(
      `Entre todos, ${formatInteger(totalAttempts)} intentos; la media es ${formatInteger(averageAttempts)}. Cada uno es un boleto: llevar más no acerca el premio. ★ hashes reales.`,
      `Between them, ${formatInteger(totalAttempts)} attempts; the average is ${formatInteger(averageAttempts)}. Each one is a ticket: more tries do not bring the prize closer. ★ real hashes.`
    );
  }

  describeLane(miner, result, coin) {
    if (!miner.isActive) return tr('parado', 'stopped');
    // A secret branch does not stop when the others find a block
    if (miner.isSecret && result?.winnerPeerId !== miner.peerId) {
      return tr(`${formatInteger(miner.attempts)} intentos · mina el #${miner.candidateHeight} en secreto`, `${formatInteger(miner.attempts)} attempts · mining #${miner.candidateHeight} in secret`);
    }
    if (result) {
      return miner.peerId === result.winnerPeerId
        ? tr(`cobra +${formatInteger(result.prize)} ${coin}`, `earns +${formatInteger(result.prize)} ${coin}`)
        : tr('tira su candidato y empieza otro', 'throws away its candidate and starts another');
    }
    const lag = miner.candidateHeight < this.raceHeight ? tr(` · aún en el #${miner.candidateHeight}`, ` · still on #${miner.candidateHeight}`) : '';
    const payment = miner.includesPayment ? tr(' · lleva tu pago', ' · has your payment') : '';
    return tr(`${formatInteger(miner.attempts)} intentos${lag}${payment}`, `${formatInteger(miner.attempts)} attempts${lag}${payment}`);
  }

  updateResult(ledger) {
    const raceHeight = ledger.bestHeight + 1;
    if (this.raceHeight !== null && raceHeight > this.raceHeight) {
      const block = ledger.blocks.find((candidate) => candidate.hash === ledger.bestTipHash);
      this.result = { winnerPeerId: block.minerPeerId, height: block.height, prize: block.reward + block.fees, since: performance.now() };
    }
    this.raceHeight = raceHeight;
  }
}
