import { tr } from '../../i18n/language.js';
import { createElement, createTable } from './domHelpers.js';
import { formatCoins, formatInteger, formatSimulatedTime, shortHash, splitLeadingZeros } from './blockchainFormat.js';

const FIELD_NOTES = {
  version: tr('Versión de las reglas', 'Version of the rules'),
  previousHash: tr('Hash del bloque padre: encadena los bloques', 'Hash of the parent block: chains the blocks'),
  merkleRoot: tr('Resume todas las transacciones del bloque', 'Summarizes every transaction in the block'),
  timestamp: tr('Segundos Unix (little-endian)', 'Unix seconds (little-endian)'),
  bits: tr('Objetivo en forma compacta', 'Target in compact form'),
  nonce: tr('Lo que el minero cambia hasta acertar', 'What the miner changes until it succeeds')
};

function hashWithZeros(hashHex) {
  const { zeros, rest } = splitLeadingZeros(hashHex);
  const code = createElement('code', 'hash-value');
  code.append(createElement('span', 'hash-zeros', zeros), rest);
  return code;
}

function scrollable(table) {
  const wrapper = createElement('div', 'table-scroll');
  wrapper.appendChild(table);
  return wrapper;
}

function describeFieldValue(name, header) {
  if (name === 'previousHash' || name === 'merkleRoot') return shortHash(header[name], 24);
  if (name === 'bits') return `0x${header.bits.toString(16)}`;
  if (name === 'timestamp') return String(header.timestamp);
  return String(header[name]);
}

// A block opened from the chain view: its 80-byte header, proof of work, transactions and Merkle tree
export class BlockDetailPanel {
  constructor(containerElement, { onProofShown = () => {} } = {}) {
    this.containerElement = containerElement;
    this.onProofShown = onProofShown;
    this.selectedTransactionIndex = null;
  }

  clear() {
    this.detail = null;
    this.containerElement.replaceChildren(createElement('p', 'panel-hint', tr('Pulsa un bloque para ver su cabecera, su prueba de trabajo y su árbol de Merkle.', 'Tap a block to see its header, its proof of work and its Merkle tree.')));
  }

  render(detail, coin) {
    if (!detail) {
      this.clear();
      return;
    }
    if (this.detail?.hash !== detail.hash) this.selectedTransactionIndex = null;
    this.detail = detail;
    this.coin = coin;
    const parts = [createElement('h3', 'panel-heading', tr(`Bloque ${detail.height}${detail.minerPeerId ? ` · minado por ${detail.minerPeerId} en ${formatSimulatedTime(detail.foundAt)}` : ' · génesis'}`, `Block ${detail.height}${detail.minerPeerId ? ` · mined by ${detail.minerPeerId} at ${formatSimulatedTime(detail.foundAt)}` : ' · genesis'}`))];
    parts.push(scrollable(createTable(
      [tr('Campo', 'Field'), tr('Valor', 'Value'), tr('Bytes en la cabecera', 'Bytes in the header'), tr('Nota', 'Note')],
      detail.headerBytes.map((part) => [part.name, describeFieldValue(part.name, detail.header), createElement('code', 'header-bytes', part.hex.length > 24 ? `${part.hex.slice(0, 24)}…` : part.hex), FIELD_NOTES[part.name]])
    )));
    const proof = createElement('div', 'proof-of-work');
    proof.append(
      createElement('p', '', tr('hash = SHA-256(SHA-256(cabecera de 80 bytes))', 'hash = SHA-256(SHA-256(80-byte header))')),
      hashWithZeros(detail.hash),
      createElement('p', '', tr('≤ objetivo', '≤ target')),
      hashWithZeros(detail.targetHex),
      createElement('p', 'panel-hint', detail.minerPeerId
        ? tr(`Dificultad ${formatInteger(detail.difficulty)}: el minero necesitó ${formatInteger(detail.attempts)} intentos. Cualquiera lo comprueba con un solo hash.`, `Difficulty ${formatInteger(detail.difficulty)}: the miner needed ${formatInteger(detail.attempts)} attempts. Anyone checks it with a single hash.`)
        : tr('El bloque génesis viene fijado en el software: no necesita prueba de trabajo.', 'The genesis block is fixed in the software: it needs no proof of work.'))
    );
    parts.push(proof);
    if (detail.confirmations !== null) {
      parts.push(createElement('p', 'panel-hint', detail.confirmations > 0
        ? tr(`${detail.confirmations} ${detail.confirmations === 1 ? 'confirmación' : 'confirmaciones'} en la cadena de ${detail.focusPeerId}.`, `${detail.confirmations} ${detail.confirmations === 1 ? 'confirmation' : 'confirmations'} on ${detail.focusPeerId}'s chain.`)
        : tr(`No está en la cadena principal de ${detail.focusPeerId}.`, `It is not on ${detail.focusPeerId}'s main chain.`)));
    }
    if (detail.coinbase) {
      const rows = [[
        '0', 'coinbase', `→ ${detail.coinbase.toTerminalId}`, formatCoins(detail.coinbase.amount, coin), tr('recompensa + comisiones', 'reward + fees')
      ]].concat(detail.transactions.map((transaction, index) => [
        String(index + 1), shortHash(transaction.txid, 10), `${transaction.fromTerminalId} → ${transaction.toTerminalId}`, formatCoins(transaction.amount, coin), tr(`comisión ${transaction.fee} · nonce ${transaction.nonce}`, `fee ${transaction.fee} · nonce ${transaction.nonce}`)
      ]));
      const table = createTable(['#', 'txid', tr('Pago', 'Payment'), tr('Cantidad', 'Amount'), tr('Detalle', 'Detail')], rows);
      [...table.tBodies[0].rows].forEach((row, index) => {
        row.classList.add('selectable-row');
        if (index === this.selectedTransactionIndex) row.classList.add('is-selected');
        row.tabIndex = 0;
        row.addEventListener('click', () => this.selectTransaction(index));
        row.addEventListener('keydown', (event) => { if (event.key === 'Enter') this.selectTransaction(index); });
      });
      parts.push(createElement('h3', 'panel-heading', tr('Transacciones (pulsa una para ver su prueba de Merkle)', 'Transactions (tap one to see its Merkle proof)')), scrollable(table));
      parts.push(this.renderMerkleTree(detail.merkleLevels));
    }
    this.containerElement.replaceChildren(...parts);
  }

  selectTransaction(index) {
    this.selectedTransactionIndex = index;
    this.onProofShown();
    this.render(this.detail, this.coin);
  }

  // Levels from the transactions (bottom) to the root (top); the path of the chosen transaction and its siblings are marked
  renderMerkleTree(levels) {
    const pathIndexes = new Map();
    const siblingIndexes = new Map();
    if (this.selectedTransactionIndex !== null) {
      let index = this.selectedTransactionIndex;
      levels.forEach((level, levelNumber) => {
        pathIndexes.set(levelNumber, index);
        if (levelNumber < levels.length - 1) siblingIndexes.set(levelNumber, Math.min(index ^ 1, level.length - 1));
        index = Math.floor(index / 2);
      });
    }
    const tree = createElement('div', 'merkle-tree');
    levels.slice().reverse().forEach((level, reversedIndex) => {
      const levelNumber = levels.length - 1 - reversedIndex;
      const row = createElement('div', 'merkle-level');
      level.forEach((hash, index) => {
        const isPath = pathIndexes.get(levelNumber) === index;
        const isSibling = siblingIndexes.get(levelNumber) === index && !isPath;
        row.appendChild(createElement('code', `merkle-node${isPath ? ' is-path' : ''}${isSibling ? ' is-sibling' : ''}`, shortHash(hash, 8)));
      });
      tree.appendChild(row);
    });
    const proofSize = siblingIndexes.size;
    const explanation = this.selectedTransactionIndex === null
      ? tr('Raíz arriba, transacciones abajo: cada nodo es SHA-256d de sus dos hijos.', 'Root on top, transactions below: each node is SHA-256d of its two children.')
      : tr(`Para probar que esa transacción está en el bloque basta con ${proofSize === 1 ? '1 hash hermano' : `${proofSize} hashes hermanos`} (en naranja) y la cabecera: un cliente ligero no necesita el bloque entero.`, `To prove that transaction is in the block, ${proofSize === 1 ? '1 sibling hash' : `${proofSize} sibling hashes`} (in orange) and the header are enough: a light client does not need the whole block.`);
    const wrapper = createElement('div', 'merkle-wrapper');
    wrapper.append(createElement('h3', 'panel-heading', tr('Árbol de Merkle', 'Merkle tree')), tree, createElement('p', 'panel-hint', explanation));
    return wrapper;
  }
}
