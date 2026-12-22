import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatInteger, formatPercent, shortHash, splitLeadingZeros } from './blockchainFormat.js';
import { syncKeyedChildren } from './keyedList.js';

const MEMPOOL_CHIPS_SHOWN = 8;
const CANDIDATE_CHIPS_SHOWN = 4;
const STATUS_SHOWN_MS = 4000;

function createChip() {
  const chip = createElement('li', 'tx-chip');
  chip.append(createElement('span', 'tx-chip-route'), createElement('span', 'tx-chip-amount'), createElement('span', 'tx-chip-fee'));
  return chip;
}

// The user's own payment comes first, so that it is never among the hidden ones
function withPaymentFirst(transactions, paymentTxid) {
  return transactions.slice().sort((first, second) => (second.txid === paymentTxid) - (first.txid === paymentTxid));
}

function updateChip(chip, transaction, coin, isInTemplate, isUserPayment) {
  chip.children[0].textContent = `${transaction.fromTerminalId} → ${transaction.toTerminalId}`;
  chip.children[1].textContent = `${formatInteger(transaction.amount)} ${coin}`;
  chip.children[2].textContent = tr(`comisión ${transaction.fee}`, `fee ${transaction.fee}`);
  chip.classList.toggle('in-template', isInTemplate);
  chip.classList.toggle('is-user-payment', isUserPayment);
  chip.title = `txid ${transaction.txid} · nonce ${transaction.nonce}`;
}

function hashLine(hashHex) {
  const { zeros, rest } = splitLeadingZeros(hashHex);
  const code = createElement('code', 'hash-value');
  code.append(createElement('span', 'hash-zeros', zeros), rest.slice(0, 16), '…');
  return code;
}

function field(label) {
  const element = createElement('div', 'candidate-field');
  element.append(createElement('span', 'candidate-field-label', label), createElement('code', 'candidate-field-value'));
  return element;
}

// The path of a payment into the chain: the observed miner's mempool and its candidate block
// trying nonces; once sealed, the block appears in the chain lane above the stage
export class BlockBuilderView {
  constructor(containerElement) {
    this.container = containerElement;
    this.build();
    this.reset();
  }

  build() {
    this.mempoolTitle = createElement('h3', 'builder-title');
    this.mempoolList = createElement('ul', 'tx-chips mempool-chips');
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
    header.append(this.fields.previous, this.fields.merkle, this.fields.bits);
    this.candidateTransactions = createElement('ul', 'tx-chips candidate-transactions');
    this.candidateMore = createElement('p', 'panel-hint candidate-more');
    this.coinbaseChip = createElement('li', 'tx-chip coinbase-chip');
    this.candidateHash = createElement('div', 'candidate-hash');
    this.meterFill = createElement('span', 'mining-meter-fill');
    const meter = createElement('div', 'mining-meter');
    meter.appendChild(this.meterFill);
    this.candidateStatus = createElement('p', 'candidate-status');
    const attempt = createElement('div', 'candidate-attempt');
    attempt.append(this.fields.nonce, createElement('span', 'candidate-attempt-arrow', '→'), this.candidateHash);
    this.candidateBlock.append(this.coinbaseChip, this.candidateTransactions, this.candidateMore, attempt, meter, this.candidateStatus, header);
    this.idleNote = createElement('p', 'panel-hint builder-idle');
    const candidateColumn = createElement('div', 'builder-column builder-candidate');
    candidateColumn.append(this.candidateTitle, this.candidateBlock, this.idleNote);

    const grid = createElement('div', 'builder-grid');
    grid.append(mempoolColumn, createElement('span', 'builder-arrow', '↓'), candidateColumn);
    this.container.replaceChildren(grid);
  }

  reset() {
    this.observedHeight = null;
    this.status = null;
    this.mempoolList.replaceChildren();
    this.candidateTransactions.replaceChildren();
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    this.renderMempool(ledger);
    this.renderCandidate(snapshot);
  }

  renderMempool(ledger) {
    const paymentTxid = ledger.paymentJourney?.txid;
    // Without miners there is no candidate block to compare with, so the chosen peer's mempool is shown
    const observedPeerId = ledger.mining.observed?.peerId;
    const mempoolPeerId = observedPeerId ?? ledger.focus?.peerId;
    const mempool = (observedPeerId ? ledger.mining.observedMempool : ledger.focus?.mempool) || [];
    const templateIds = new Set((ledger.mining.observed?.transactions || []).map((transaction) => transaction.txid));
    this.mempoolTitle.textContent = mempoolPeerId ? tr(`Mempool de ${mempoolPeerId}: los pagos que esperan`, `Mempool of ${mempoolPeerId}: the payments waiting`) : 'Mempool';
    const entries = withPaymentFirst(mempool.slice().sort((first, second) => second.fee - first.fee), paymentTxid);
    syncKeyedChildren(this.mempoolList, entries.slice(0, MEMPOOL_CHIPS_SHOWN), {
      keyOf: (entry) => entry.txid,
      create: createChip,
      update: (chip, entry) => updateChip(chip, entry, ledger.coin, templateIds.has(entry.txid), entry.txid === paymentTxid)
    });
    const hidden = entries.length - MEMPOOL_CHIPS_SHOWN;
    this.mempoolNote.textContent = entries.length === 0
      ? tr('Vacía: no hay pagos esperando.', 'Empty: no payments are waiting.')
      : `${hidden > 0 ? tr(`y ${hidden} más. `, `and ${hidden} more. `) : ''}${tr('En amarillo, los ya elegidos (comisión más alta primero).', 'In yellow, the ones already picked (highest fee first).')}`;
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
      this.idleNote.textContent = observedMiner?.isActive
        ? tr(`En cuanto empiece la simulación, ${observedMiner.peerId} preparará aquí su bloque.`, `As soon as the simulation starts, ${observedMiner.peerId} will prepare its block here.`)
        : tr('El minero observado está parado (hash rate 0 o fuera del anillo).', 'The observed miner is stopped (hash rate 0 or off the ring).');
      return;
    }
    this.updateStatus(ledger, observed);
    this.candidateTitle.textContent = tr(`Bloque candidato #${observed.height} de ${observed.peerId}`, `Candidate block #${observed.height} of ${observed.peerId}`);
    this.fields.previous.lastChild.textContent = shortHash(observed.header.previousHash, 12);
    this.fields.merkle.lastChild.textContent = shortHash(observed.header.merkleRoot, 12);
    this.fields.bits.lastChild.textContent = `0x${observed.header.bits.toString(16)}`;
    this.fields.nonce.lastChild.textContent = formatInteger(observed.nextNonce);
    this.coinbaseChip.textContent = tr(`coinbase → ${observed.peerId}: ${formatInteger(observed.coinbaseAmount)} ${ledger.coin} (recompensa + comisiones)`, `coinbase → ${observed.peerId}: ${formatInteger(observed.coinbaseAmount)} ${ledger.coin} (reward + fees)`);
    const paymentTxid = ledger.paymentJourney?.txid;
    const transactions = withPaymentFirst(observed.transactions || [], paymentTxid);
    const hiddenCount = transactions.length - CANDIDATE_CHIPS_SHOWN;
    this.candidateMore.hidden = hiddenCount <= 0;
    this.candidateMore.textContent = tr(`y ${hiddenCount} más`, `and ${hiddenCount} more`);
    syncKeyedChildren(this.candidateTransactions, transactions.slice(0, CANDIDATE_CHIPS_SHOWN), {
      keyOf: (transaction) => transaction.txid,
      create: createChip,
      update: (chip, transaction) => updateChip(chip, transaction, ledger.coin, true, transaction.txid === paymentTxid)
    });
    const latest = observed.recentAttempts[observed.recentAttempts.length - 1];
    this.candidateHash.replaceChildren(
      createElement('span', 'candidate-field-label', tr('último hash', 'latest hash')),
      latest ? hashLine(latest.hash) : createElement('code', 'hash-value', '…'),
      createElement('span', 'candidate-field-label', tr(`necesita ${observed.targetZeroBits} bits a cero; el mejor: ${observed.best ? observed.best.zeroBits : 0}`, `needs ${observed.targetZeroBits} zero bits; best: ${observed.best ? observed.best.zeroBits : 0}`))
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
        ? { kind: 'sealed', since: performance.now(), text: tr(`¡Sellado! ${observed.peerId} encontró un nonce válido para el bloque #${block.height} tras ${formatInteger(block.attempts)} intentos: lo añade a la cadena (arriba) y cobra ${formatInteger(block.reward + block.fees)} ${ledger.coin}.`, `Sealed! ${observed.peerId} found a valid nonce for block #${block.height} after ${formatInteger(block.attempts)} attempts: it adds it to the chain (above) and collects ${formatInteger(block.reward + block.fees)} ${ledger.coin}.`) }
        : { kind: 'lost', since: performance.now(), text: tr(`${winner ? winner.minerPeerId : '?'} encontró antes el bloque #${this.observedHeight} y se lleva el premio: ${observed.peerId} tira todo su trabajo y empieza otro candidato encima.`, `${winner ? winner.minerPeerId : '?'} found block #${this.observedHeight} first and takes the prize: ${observed.peerId} throws away all its work and starts another candidate on top.`) };
    }
    this.observedHeight = observed.height;
  }
}
