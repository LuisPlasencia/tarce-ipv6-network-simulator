import { tr } from '../../i18n/language.js';
import { createElement, createTable, createSelectOption } from './domHelpers.js';
import { formatInteger, formatNumber, formatPercent } from './blockchainFormat.js';

const HASHRATE_CHOICES = [0, 500, 1000, 1500, 2000, 3000, 4000, 8000];

// The miners' hash rates (simulated hashes per second) and what they imply for the block time
export class MiningPanel {
  constructor({ tableElement, summaryElement, onCommand }) {
    this.tableElement = tableElement;
    this.summaryElement = summaryElement;
    this.onCommand = onCommand;
    this.minerSignature = '';
    this.cellsByPeerId = new Map();
  }

  reset() {
    this.minerSignature = '';
  }

  render(snapshot) {
    const mining = snapshot.ledger.mining;
    const signature = mining.miners.map((miner) => miner.peerId).join(',');
    if (signature !== this.minerSignature) {
      this.minerSignature = signature;
      this.buildTable(mining.miners);
    }
    const totalBlocks = mining.miners.reduce((total, miner) => total + miner.blocksFound, 0);
    for (const miner of mining.miners) {
      const cells = this.cellsByPeerId.get(miner.peerId);
      if (miner.isAttacker) cells.select.textContent = `${formatInteger(miner.hashrate)} H/s`;
      else if (document.activeElement !== cells.select) cells.select.value = String(miner.hashrate);
      cells.share.textContent = mining.networkHashrate > 0 && miner.isActive ? formatPercent(miner.hashrate / mining.networkHashrate) : '—';
      cells.blocks.textContent = totalBlocks > 0 ? `${miner.blocksFound} (${formatPercent(miner.blocksFound / totalBlocks)})` : '0';
      const activeLabel = miner.isAttacker ? tr('atacante', 'attacker') : miner.isObserved ? tr('hash real', 'real hashing') : tr('minando', 'mining');
      cells.status.textContent = miner.isActive ? activeLabel : tr('parado', 'stopped');
    }
    const difficulty = mining.difficulty;
    const expectedSeconds = mining.networkHashrate > 0 ? difficulty.difficulty / mining.networkHashrate : null;
    this.summaryElement.replaceChildren(
      createElement('p', '', tr(`Hash rate de la red: ${formatInteger(mining.networkHashrate)} H/s`, `Network hash rate: ${formatInteger(mining.networkHashrate)} H/s`)),
      createElement('p', '', tr(`Dificultad D = ${formatInteger(difficulty.difficulty)} intentos por bloque`, `Difficulty D = ${formatInteger(difficulty.difficulty)} attempts per block`)),
      createElement('p', '', expectedSeconds === null
        ? tr('Sin mineros activos no se crean bloques.', 'With no active miners no blocks are created.')
        : tr(`Tiempo esperado entre bloques = D / hash rate = ${formatNumber(expectedSeconds, 1)} s (objetivo ${snapshot.ledger.parameters.targetBlockSeconds} s)`, `Expected time between blocks = D / hash rate = ${formatNumber(expectedSeconds, 1)} s (target ${snapshot.ledger.parameters.targetBlockSeconds} s)`)),
      createElement('p', 'panel-hint', tr(`La dificultad se reajusta en el bloque ${difficulty.nextRetargetHeight}.`, `Difficulty is readjusted at block ${difficulty.nextRetargetHeight}.`))
    );
  }

  buildTable(miners) {
    this.cellsByPeerId.clear();
    const rows = miners.map((miner) => {
      if (miner.isAttacker) {
        const cells = { select: createElement('span'), share: createElement('span'), blocks: createElement('span'), status: createElement('span') };
        this.cellsByPeerId.set(miner.peerId, cells);
        return [`${miner.peerId} ⚠`, cells.select, cells.share, cells.blocks, cells.status];
      }
      const select = document.createElement('select');
      select.setAttribute('aria-label', tr(`Hash rate de ${miner.peerId}`, `Hash rate of ${miner.peerId}`));
      const choices = HASHRATE_CHOICES.includes(miner.hashrate) ? HASHRATE_CHOICES : [...HASHRATE_CHOICES, miner.hashrate].sort((first, second) => first - second);
      select.replaceChildren(...choices.map((hashrate) => createSelectOption(String(hashrate), `${formatInteger(hashrate)} H/s`)));
      select.value = String(miner.hashrate);
      select.addEventListener('change', () => this.onCommand({ action: 'set-hashrate', peerId: miner.peerId, hashrate: Number(select.value) }));
      const cells = { select, share: createElement('span'), blocks: createElement('span'), status: createElement('span') };
      this.cellsByPeerId.set(miner.peerId, cells);
      return [miner.isObserved ? `${miner.peerId} ★` : miner.peerId, select, cells.share, cells.blocks, cells.status];
    });
    this.tableElement.replaceChildren(
      createTable([tr('Minero', 'Miner'), 'Hash rate', tr('Cuota', 'Share'), tr('Bloques', 'Blocks'), tr('Estado', 'Status')], rows),
      createElement('p', 'panel-hint', tr('★ hashea de verdad (SHA-256 real en este navegador); los demás sortean cuándo aciertan y luego buscan su nonce real.', '★ really hashes (real SHA-256 in this browser); the others draw when they succeed and then search for their real nonce.')),
      ...(miners.some((miner) => miner.isAttacker) ? [createElement('p', 'panel-hint', tr('⚠ El atacante se controla desde la pestaña «Ataques».', '⚠ The attacker is controlled from the “Attacks” tab.'))] : [])
    );
  }
}
