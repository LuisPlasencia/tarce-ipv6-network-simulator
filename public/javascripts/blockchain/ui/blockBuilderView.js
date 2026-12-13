import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatInteger, formatPercent, shortHash, splitLeadingZeros } from './blockchainFormat.js';
import { syncKeyedChildren } from './keyedList.js';

const MEMPOOL_CHIPS_SHOWN = 10;
const CHAIN_HEIGHTS_SHOWN = 6;
const STATUS_SHOWN_MS = 4000;

function createChip() {
  const chip = createElement('li', 'tx-chip');
  chip.append(createElement('span', 'tx-chip-route'), createElement('span', 'tx-chip-amount'), createElement('span', 'tx-chip-fee'));
  return chip;
}

function updateChip(chip, transaction, coin, isInTemplate) {
  chip.children[0].textContent = `${transaction.fromTerminalId} → ${transaction.toTerminalId}`;
  chip.children[1].textContent = `${formatInteger(transaction.amount)} ${coin}`;
  chip.children[2].textContent = tr(`comisión ${transaction.fee}`, `fee ${transaction.fee}`);
  chip.classList.toggle('in-template', isInTemplate);
  chip.title = `txid ${transaction.txid} · nonce ${transaction.nonce}`;
}

function hashLine(hashHex) {
  const { zeros, rest } = splitLeadingZeros(hashHex);
  const code = createElement('code', 'hash-value');
  code.append(createElement('span', 'hash-zeros', zeros), rest.slice(0, 20), '…');
  return code;
}

function field(label) {
  const element = createElement('div', 'candidate-field');
  element.append(createElement('span', 'candidate-field-label', label), createElement('code', 'candidate-field-value'));
  return element;
}

// The path of a payment into the chain: the chosen peer's mempool, the observed miner's candidate block
// trying nonces, and the chain growing block by block (stale blocks hang below their height)
export class BlockBuilderView {
  constructor(containerElement) {
    this.container = containerElement;
    this.build();
    this.reset();
  }

  build() {
    const heading = createElement('div', 'builder-heading');
    heading.append(
      createElement('h2', 'panel-heading', tr('Cómo se construye un bloque', 'How a block is built')),
      createElement('p', 'panel-hint', tr('Las transacciones esperan en la mempool, el minero llena un bloque candidato y prueba nonces hasta que el hash cae bajo el objetivo; entonces el bloque se sella y se encadena.', 'Transactions wait in the mempool, the miner fills a candidate block and tries nonces until the hash falls below the target; then the block is sealed and chained.'))
    );
    this.mempoolTitle = createElement('h3', 'builder-title');
    this.mempoolList = createElement('ul', 'tx-chips');
    this.mempoolNote = createElement('p', 'panel-hint');
    const mempoolColumn = createElement('div', 'builder-column builder-mempool');
    mempoolColumn.append(this.mempoolTitle, this.mempoolList, this.mempoolNote);

    this.candidateTitle = createElement('h3', 'builder-title');
    this.candidateBlock = createElement('div', 'candidate-block');
    this.fields = {
      previous: field(tr('hash anterior', 'previous hash')),
      merkle: field(tr('raíz de Merkle', 'Merkle root')),
      bits: field(tr('objetivo (bits)', 'target (bits)')),
      nonce: field('nonce')
    };
    this.fields.nonce.classList.add('candidate-nonce');
    const header = createElement('div', 'candidate-header');
    header.append(...Object.values(this.fields));
    this.candidateTransactions = createElement('ul', 'tx-chips candidate-transactions');
    this.coinbaseChip = createElement('li', 'tx-chip coinbase-chip');
    this.candidateHash = createElement('div', 'candidate-hash');
    this.meterFill = createElement('span', 'mining-meter-fill');
    const meter = createElement('div', 'mining-meter');
    meter.appendChild(this.meterFill);
    this.candidateStatus = createElement('p', 'candidate-status');
    this.candidateBlock.append(header, this.coinbaseChip, this.candidateTransactions, this.candidateHash, meter, this.candidateStatus);
    this.idleNote = createElement('p', 'panel-hint builder-idle');
    const candidateColumn = createElement('div', 'builder-column builder-candidate');
    candidateColumn.append(this.candidateTitle, this.candidateBlock, this.idleNote);

    this.chainTitle = createElement('h3', 'builder-title', tr('Cadena (punta con más trabajo)', 'Chain (tip with the most work)'));
    this.chainStrip = createElement('div', 'chain-strip');
    const chainColumn = createElement('div', 'builder-column builder-chain');
    chainColumn.append(this.chainTitle, this.chainStrip);

    const grid = createElement('div', 'builder-grid');
    grid.append(mempoolColumn, createElement('span', 'builder-arrow', '→'), candidateColumn, createElement('span', 'builder-arrow', '→'), chainColumn);
    this.container.replaceChildren(heading, grid);
  }

  reset() {
    this.observedHeight = null;
    this.status = null;
    this.mempoolList.replaceChildren();
    this.candidateTransactions.replaceChildren();
    this.chainStrip.replaceChildren();
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    this.renderMempool(ledger);
    this.renderCandidate(snapshot);
    this.renderChain(snapshot);
  }

  renderMempool(ledger) {
    const focus = ledger.focus;
    const templateIds = new Set((ledger.mining.observed?.transactions || []).map((transaction) => transaction.txid));
    this.mempoolTitle.textContent = focus ? tr(`Mempool de ${focus.peerId}`, `Mempool of ${focus.peerId}`) : 'Mempool';
    const entries = focus ? focus.mempool.slice().sort((first, second) => second.fee - first.fee) : [];
    syncKeyedChildren(this.mempoolList, entries.slice(0, MEMPOOL_CHIPS_SHOWN), {
      keyOf: (entry) => entry.txid,
      create: createChip,
      update: (chip, entry) => updateChip(chip, entry, ledger.coin, templateIds.has(entry.txid))
    });
    const hidden = entries.length - MEMPOOL_CHIPS_SHOWN;
    this.mempoolNote.textContent = entries.length === 0
      ? tr('Vacía: envía un pago desde «Cartera».', 'Empty: send a payment from “Wallet”.')
      : `${hidden > 0 ? tr(`y ${hidden} más. `, `and ${hidden} more. `) : ''}${tr('Ordenadas por comisión: las más altas entran antes (máximo 8 por bloque).', 'Sorted by fee: the highest go in first (at most 8 per block).')}`;
  }

  renderCandidate(snapshot) {
    const ledger = snapshot.ledger;
    const observed = ledger.mining.observed;
    const observedMiner = ledger.mining.miners.find((miner) => miner.isObserved);
    const isMining = Boolean(observed?.isActive && observedMiner?.isActive);
    this.candidateBlock.hidden = !isMining;
    this.idleNote.hidden = isMining;
    if (!ledger.hasMining) {
      this.candidateTitle.textContent = tr('Bloque candidato', 'Candidate block');
      this.idleNote.textContent = tr('En este nivel nadie mina: las transacciones esperan en la mempool. Los bloques llegan en el nivel 4.', 'Nobody mines in this level: transactions wait in the mempool. Blocks arrive in level 4.');
      return;
    }
    if (!isMining) {
      this.candidateTitle.textContent = tr('Bloque candidato', 'Candidate block');
      this.idleNote.textContent = tr('El minero observado está parado (hash rate 0 o fuera del anillo).', 'The observed miner is stopped (hash rate 0 or off the ring).');
      return;
    }
    this.updateStatus(ledger, observed);
    this.candidateTitle.textContent = tr(`Bloque candidato #${observed.height} de ${observed.peerId}`, `Candidate block #${observed.height} of ${observed.peerId}`);
    this.fields.previous.lastChild.textContent = shortHash(observed.header.previousHash, 12);
    this.fields.merkle.lastChild.textContent = shortHash(observed.header.merkleRoot, 12);
    this.fields.bits.lastChild.textContent = `0x${observed.header.bits.toString(16)}`;
    this.fields.nonce.lastChild.textContent = formatInteger(observed.nextNonce);
    this.coinbaseChip.textContent = tr(`coinbase → ${observed.peerId}: ${formatInteger(observed.coinbaseAmount)} ${ledger.coin} (recompensa + comisiones)`, `coinbase → ${observed.peerId}: ${formatInteger(observed.coinbaseAmount)} ${ledger.coin} (reward + fees)`);
    syncKeyedChildren(this.candidateTransactions, observed.transactions || [], {
      keyOf: (transaction) => transaction.txid,
      create: createChip,
      update: (chip, transaction) => updateChip(chip, transaction, ledger.coin, true)
    });
    const latest = observed.recentAttempts[observed.recentAttempts.length - 1];
    this.candidateHash.replaceChildren(
      createElement('span', 'candidate-field-label', tr('último hash', 'latest hash')),
      latest ? hashLine(latest.hash) : createElement('code', 'hash-value', '…'),
      createElement('span', 'candidate-field-label', tr(`necesita ${observed.targetZeroBits} bits a cero; el mejor intento: ${observed.best ? observed.best.zeroBits : 0}`, `needs ${observed.targetZeroBits} zero bits; best attempt: ${observed.best ? observed.best.zeroBits : 0}`))
    );
    const expected = ledger.mining.difficulty.difficulty;
    this.meterFill.style.width = `${Math.min(100, (observed.templateAttempts / expected) * 100).toFixed(1)}%`;
    const status = this.status && performance.now() - this.status.since < STATUS_SHOWN_MS ? this.status : null;
    this.candidateBlock.classList.toggle('is-sealed', status?.kind === 'sealed');
    this.candidateBlock.classList.toggle('is-lost', status?.kind === 'lost');
    this.candidateStatus.textContent = status
      ? status.text
      : tr(`Probando nonces: ${formatInteger(observed.templateAttempts)} intentos (${formatPercent(observed.templateAttempts / expected)} de la media). Cada intento es un boleto de lotería.`, `Trying nonces: ${formatInteger(observed.templateAttempts)} attempts (${formatPercent(observed.templateAttempts / expected)} of the average). Every attempt is a lottery ticket.`);
  }

  // When the candidate's height moves on, either this miner sealed the block or someone else got there first
  updateStatus(ledger, observed) {
    if (this.observedHeight !== null && observed.height > this.observedHeight) {
      const block = ledger.blocks.find((candidate) => candidate.height === this.observedHeight && candidate.minerPeerId === observed.peerId);
      const winner = ledger.blocks.find((candidate) => candidate.height === this.observedHeight);
      this.status = block
        ? { kind: 'sealed', since: performance.now(), text: tr(`¡Sellado! ${observed.peerId} encontró un nonce válido para el bloque #${block.height} tras ${formatInteger(block.attempts)} intentos y lo encadena.`, `Sealed! ${observed.peerId} found a valid nonce for block #${block.height} after ${formatInteger(block.attempts)} attempts and chains it.`) }
        : { kind: 'lost', since: performance.now(), text: tr(`${winner ? winner.minerPeerId : '?'} encontró antes el bloque #${this.observedHeight}: ${observed.peerId} descarta su candidato y empieza otro encima.`, `${winner ? winner.minerPeerId : '?'} found block #${this.observedHeight} first: ${observed.peerId} drops its candidate and starts another on top.`) };
    }
    this.observedHeight = observed.height;
  }

  renderChain(snapshot) {
    const ledger = snapshot.ledger;
    const onlineCount = snapshot.peers.filter((peer) => peer.isOnline).length;
    const blockByHash = new Map(ledger.blocks.map((block) => [block.hash, block]));
    const mainHashes = new Set();
    for (let cursor = blockByHash.get(ledger.bestTipHash); cursor; cursor = blockByHash.get(cursor.parentHash)) mainHashes.add(cursor.hash);
    const lowest = Math.max(0, ledger.bestHeight - CHAIN_HEIGHTS_SHOWN + 1);
    const columns = [];
    for (let height = lowest; height <= ledger.bestHeight; height += 1) {
      const atHeight = ledger.blocks.filter((block) => block.height === height);
      columns.push({ height, blocks: atHeight.sort((first, second) => Number(mainHashes.has(second.hash)) - Number(mainHashes.has(first.hash))) });
    }
    syncKeyedChildren(this.chainStrip, columns, {
      keyOf: (column) => column.height,
      create: () => createElement('div', 'chain-column'),
      update: (columnElement, column) => syncKeyedChildren(columnElement, column.blocks, {
        keyOf: (block) => block.hash,
        create: () => {
          const card = createElement('div', 'chain-card');
          card.append(createElement('span', 'chain-card-height'), createElement('span', 'chain-card-miner'), createElement('span', 'chain-card-hash'), createElement('span', 'chain-card-holders'));
          const bar = createElement('span', 'chain-card-bar');
          bar.appendChild(createElement('span', 'chain-card-bar-fill'));
          card.appendChild(bar);
          return card;
        },
        update: (card, block) => {
          const isMain = mainHashes.has(block.hash);
          card.classList.toggle('is-main', isMain);
          card.classList.toggle('is-stale', !isMain);
          card.children[0].textContent = `#${block.height}`;
          card.children[1].textContent = block.minerPeerId ? tr(`${block.minerPeerId} · ${block.transactionCount} tx`, `${block.minerPeerId} · ${block.transactionCount} tx`) : tr('génesis', 'genesis');
          card.children[2].textContent = shortHash(block.hash, 8);
          card.children[3].textContent = tr(`en ${block.holderCount}/${onlineCount} peers`, `on ${block.holderCount}/${onlineCount} peers`);
          card.children[4].firstChild.style.width = `${Math.min(100, (block.holderCount / Math.max(1, onlineCount)) * 100)}%`;
          card.title = isMain ? block.hash : tr(`Bloque huérfano: perdió la carrera a esta altura. ${block.hash}`, `Stale block: it lost the race at this height. ${block.hash}`);
        }
      })
    });
    this.chainStrip.scrollLeft = this.chainStrip.scrollWidth;
  }
}
