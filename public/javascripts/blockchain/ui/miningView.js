import { tr } from '../../i18n/language.js';
import { createElement, createTable, createStatTile } from './domHelpers.js';
import { formatInteger, formatNumber, formatPercent, formatSimulatedTime, shortHash, splitLeadingZeros } from './blockchainFormat.js';

function hashWithZeros(hashHex, className = 'hash-value') {
  const { zeros, rest } = splitLeadingZeros(hashHex);
  const code = createElement('code', className);
  code.append(createElement('span', 'hash-zeros', zeros), rest);
  return code;
}

// Live view of the observed miner trying nonces, plus the lottery as a whole: shares, block times and difficulty
export class MiningView {
  constructor({ observedElement, tilesElement, recentBlocksElement }) {
    this.observedElement = observedElement;
    this.tilesElement = tilesElement;
    this.recentBlocksElement = recentBlocksElement;
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    const mining = ledger.mining;
    this.renderObserved(mining, ledger);
    const difficulty = mining.difficulty;
    const totalBlocks = mining.miners.reduce((total, miner) => total + miner.blocksFound, 0);
    this.tilesElement.replaceChildren(
      createStatTile(tr('Altura', 'Height'), String(ledger.bestHeight)),
      createStatTile(tr('Dificultad', 'Difficulty'), formatInteger(difficulty.difficulty), `bits 0x${difficulty.bits.toString(16)}`),
      createStatTile(tr('Tiempo medio entre bloques', 'Mean time between blocks'), difficulty.averageBlockSeconds === null ? '—' : `${formatNumber(difficulty.averageBlockSeconds, 1)} s`, tr(`objetivo ${ledger.parameters.targetBlockSeconds} s`, `target ${ledger.parameters.targetBlockSeconds} s`)),
      createStatTile(tr('Hash rate de la red', 'Network hash rate'), `${formatInteger(mining.networkHashrate)} H/s`),
      createStatTile(tr('Próximo reajuste', 'Next retarget'), `#${difficulty.nextRetargetHeight}`, tr(`cada ${ledger.parameters.retargetInterval} bloques`, `every ${ledger.parameters.retargetInterval} blocks`)),
      createStatTile(tr('Bloques minados', 'Blocks mined'), String(totalBlocks))
    );
    const blocks = ledger.blockPropagation.slice().reverse();
    this.recentBlocksElement.replaceChildren(blocks.length === 0
      ? createElement('p', 'panel-hint', tr('Todavía no se ha minado ningún bloque.', 'No block has been mined yet.'))
      : createTable(
        [tr('Bloque', 'Block'), tr('Minero', 'Miner'), tr('Encontrado', 'Found'), tr('Peers que lo tienen', 'Peers holding it'), tr('p50 / p100 de propagación', 'Propagation p50 / p100')],
        blocks.map((block) => [
          `#${block.height} · ${shortHash(block.hash, 8)}`,
          block.minerPeerId,
          formatSimulatedTime(block.foundAt),
          String(block.reachedCount),
          block.spreadAllMs === null ? '—' : `${formatNumber(block.spreadHalfMs, 0)} / ${formatNumber(block.spreadAllMs, 0)} ms`
        ])
      ));
  }

  renderObserved(mining, ledger) {
    const observed = mining.observed;
    const observedMiner = mining.miners.find((miner) => miner.isObserved);
    if (!observed || !observed.isActive || !observedMiner?.isActive) {
      this.observedElement.replaceChildren(createElement('p', 'panel-hint', tr('El minero observado está parado (hash rate 0 o fuera del anillo).', 'The observed miner is stopped (hash rate 0 or off the ring).')));
      return;
    }
    const header = observed.header;
    const expected = mining.difficulty.difficulty;
    const progress = Math.min(1, observed.templateAttempts / expected);
    const heading = createElement('h3', 'panel-heading', tr(
      `${observed.peerId} intenta minar el bloque ${observed.height} · ${formatInteger(observedMiner.hashrate)} hashes por segundo simulado`,
      `${observed.peerId} tries to mine block ${observed.height} · ${formatInteger(observedMiner.hashrate)} hashes per simulated second`
    ));
    const template = createTable([tr('Plantilla', 'Template'), tr('Valor', 'Value')], [
      [tr('Padre', 'Parent'), shortHash(header.previousHash, 20)],
      [tr('Raíz de Merkle', 'Merkle root'), `${shortHash(header.merkleRoot, 20)} (${observed.transactionCount} tx + coinbase, ${tr('comisiones', 'fees')} ${observed.fees})`],
      ['timestamp · bits', `${header.timestamp} · 0x${header.bits.toString(16)}`],
      [tr('Siguiente nonce', 'Next nonce'), formatInteger(observed.nextNonce)]
    ]);
    const targetLine = createElement('div', 'target-line');
    targetLine.append(createElement('span', 'signature-label', tr('Objetivo', 'Target')), hashWithZeros(observed.targetHex));
    const attempts = createTable(
      ['nonce', tr('SHA-256d de la cabecera', 'SHA-256d of the header'), tr('Bits a cero', 'Zero bits'), tr('¿≤ objetivo?', '≤ target?')],
      observed.recentAttempts.slice().reverse().map((attempt) => [formatInteger(attempt.nonce), hashWithZeros(attempt.hash), String(attempt.zeroBits), attempt.isWinner ? '✓' : '✗'])
    );
    const best = observed.best
      ? createElement('p', 'panel-hint', tr(
        `Mejor intento con esta plantilla: ${observed.best.zeroBits} bits a cero (hacen falta unos ${observed.targetZeroBits}).`,
        `Best attempt with this template: ${observed.best.zeroBits} zero bits (about ${observed.targetZeroBits} are needed).`
      ))
      : createElement('p', 'panel-hint', '');
    const meter = createElement('div', 'mining-meter');
    const fill = createElement('span', 'mining-meter-fill');
    fill.style.width = `${(progress * 100).toFixed(1)}%`;
    meter.appendChild(fill);
    const progressText = createElement('p', 'panel-hint', tr(
      `${formatInteger(observed.templateAttempts)} intentos con esta plantilla frente a ${formatInteger(expected)} de media (${formatPercent(observed.templateAttempts / expected)}). Cada intento acierta con probabilidad 1/D: no hay progreso acumulado, es una lotería.`,
      `${formatInteger(observed.templateAttempts)} attempts with this template against ${formatInteger(expected)} on average (${formatPercent(observed.templateAttempts / expected)}). Each attempt wins with probability 1/D: there is no accumulated progress, it is a lottery.`
    ));
    const attemptsScroller = createElement('div', 'table-scroll');
    attemptsScroller.appendChild(attempts);
    this.observedElement.replaceChildren(heading, template, targetLine, attemptsScroller, best, meter, progressText);
  }
}
