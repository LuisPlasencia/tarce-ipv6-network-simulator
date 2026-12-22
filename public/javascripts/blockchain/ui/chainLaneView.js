import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatInteger, shortHash } from './blockchainFormat.js';
import { syncKeyedChildren } from './keyedList.js';

const HEIGHTS_SHOWN = 8;
const TRANSACTION_DOTS_SHOWN = 8;
const NEXT_BLOCK_KEY = 'next-block';

function createBlockCard() {
  const card = createElement('button', 'lane-block');
  card.type = 'button';
  const top = createElement('span', 'lane-block-top');
  top.append(createElement('span', 'lane-block-height'), createElement('span', 'lane-block-miner'));
  const summary = createElement('span', 'lane-block-summary');
  summary.append(createElement('span', 'lane-block-dots'), createElement('span', 'lane-block-count'), createElement('span', 'lane-block-reward'));
  const bar = createElement('span', 'lane-block-bar');
  bar.appendChild(createElement('span', 'lane-block-bar-fill'));
  card.append(top, summary, bar, createElement('span', 'lane-block-footer'));
  return card;
}

function createColumn() {
  const column = createElement('div', 'lane-column');
  column.append(createBlockCard(), createElement('div', 'lane-stale-list'));
  return column;
}

// The best chain as a row of blocks above the stage: whoever sealed each one (its colour), what is inside,
// what its miner earned, how many peers already hold it and how deep it is buried; stale blocks hang below
export class ChainLaneView {
  constructor(containerElement, { minerPalette, onBlockSelected }) {
    this.container = containerElement;
    this.minerPalette = minerPalette;
    this.onBlockSelected = onBlockSelected;
    this.caption = createElement('div', 'lane-caption');
    this.caption.append(
      createElement('strong', null, tr('Cadena de bloques', 'Blockchain')),
      createElement('span', null, tr('la de más trabajo', 'the one with most work'))
    );
    this.strip = createElement('div', 'lane-strip');
    this.container.replaceChildren(this.caption, this.strip);
    this.container.addEventListener('click', (event) => {
      const card = event.target.closest('.lane-block[data-hash], .lane-stale[data-hash]');
      if (card) this.onBlockSelected(card.dataset.hash);
    });
  }

  reset() {
    this.strip.replaceChildren();
  }

  cardOf(hash) {
    return this.strip.querySelector(`.lane-block[data-hash="${hash}"]`);
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    const onlineCount = snapshot.peers.filter((peer) => peer.isOnline).length;
    const lowestHeight = Math.max(0, ledger.bestHeight - HEIGHTS_SHOWN + 1);
    const columns = [];
    for (let height = lowestHeight; height <= ledger.bestHeight; height += 1) {
      const atHeight = ledger.blocks.filter((block) => block.height === height);
      const mainBlock = atHeight.find((block) => block.isMain);
      if (mainBlock) columns.push({ key: mainBlock.hash, block: mainBlock, staleBlocks: atHeight.filter((block) => !block.isMain) });
    }
    columns.push({ key: NEXT_BLOCK_KEY, block: null, staleBlocks: [] });
    syncKeyedChildren(this.strip, columns, {
      keyOf: (column) => column.key,
      create: createColumn,
      update: (columnElement, column) => this.updateColumn(columnElement, column, { ledger, onlineCount })
    });
    this.strip.scrollLeft = this.strip.scrollWidth;
  }

  updateColumn(columnElement, column, context) {
    const card = columnElement.firstChild;
    if (column.block) {
      this.updateBlockCard(card, column.block, context);
    } else {
      this.updateNextCard(card, context.ledger);
    }
    syncKeyedChildren(columnElement.lastChild, column.staleBlocks, {
      keyOf: (block) => block.hash,
      create: () => createElement('button', 'lane-stale'),
      update: (chip, block) => {
        chip.type = 'button';
        chip.dataset.hash = block.hash;
        chip.style.setProperty('--miner-color', this.minerPalette.colorOf(block.minerPeerId));
        chip.textContent = tr(`huérfano de ${block.minerPeerId}: no cobra`, `stale, by ${block.minerPeerId}: earns nothing`);
        chip.title = tr(
          `Bloque #${block.height} de ${block.minerPeerId}: perdió la carrera a esta altura, así que su recompensa no cuenta. ${block.hash}`,
          `Block #${block.height} by ${block.minerPeerId}: it lost the race at this height, so its reward does not count. ${block.hash}`
        );
      }
    });
  }

  updateBlockCard(card, block, { ledger, onlineCount }) {
    const isGenesis = block.height === 0;
    const confirmations = ledger.bestHeight - block.height + 1;
    card.dataset.hash = block.hash;
    card.classList.remove('is-next');
    card.classList.toggle('is-genesis', isGenesis);
    card.classList.toggle('is-tip', block.hash === ledger.bestTipHash);
    card.style.setProperty('--miner-color', isGenesis ? '#9AA9BA' : this.minerPalette.colorOf(block.minerPeerId));
    const [top, summary, bar, footer] = card.children;
    const [dots, count, reward] = summary.children;
    top.children[0].textContent = `#${block.height}`;
    top.children[1].textContent = isGenesis ? tr('génesis', 'genesis') : block.minerPeerId;
    dots.textContent = '●'.repeat(Math.min(TRANSACTION_DOTS_SHOWN, block.transactionCount));
    count.textContent = isGenesis ? '' : `${block.transactionCount} tx ·`;
    reward.textContent = isGenesis
      ? tr(`${formatInteger(ledger.parameters.genesisBalance)} ${ledger.coin} por cartera`, `${formatInteger(ledger.parameters.genesisBalance)} ${ledger.coin} per wallet`)
      : `+${formatInteger(block.reward + block.fees)} ${ledger.coin}`;
    reward.title = isGenesis ? '' : tr(
      `${block.reward} ${ledger.coin} nuevos de recompensa + ${block.fees} de comisiones de sus transacciones`,
      `${block.reward} new ${ledger.coin} as reward + ${block.fees} in fees from its transactions`
    );
    bar.firstChild.style.width = `${Math.min(100, (block.holderCount / Math.max(1, onlineCount)) * 100)}%`;
    footer.textContent = block.hash === ledger.bestTipHash
      ? tr(`punta · en ${block.holderCount}/${onlineCount} peers`, `tip · on ${block.holderCount}/${onlineCount} peers`)
      : tr(`${confirmations} confirmaciones`, `${confirmations} confirmations`);
    card.title = tr(
      `Bloque #${block.height} · hash ${shortHash(block.hash, 16)} · nonce ${formatInteger(block.nonce)}. Pulsa para abrirlo.`,
      `Block #${block.height} · hash ${shortHash(block.hash, 16)} · nonce ${formatInteger(block.nonce)}. Click to open it.`
    );
  }

  updateNextCard(card, ledger) {
    delete card.dataset.hash;
    card.classList.add('is-next');
    card.classList.remove('is-genesis', 'is-tip');
    card.style.removeProperty('--miner-color');
    const [top, summary, bar, footer] = card.children;
    const [dots, count, reward] = summary.children;
    top.children[0].textContent = `#${ledger.bestHeight + 1}`;
    top.children[1].textContent = '?';
    dots.textContent = '';
    count.textContent = '';
    bar.firstChild.style.width = '0%';
    if (!ledger.hasMining) {
      reward.textContent = tr('nadie mina aún', 'nobody mines yet');
      footer.textContent = tr('los pagos esperan', 'payments wait');
      card.title = tr('En este nivel no hay mineros: los pagos se difunden pero ningún bloque los confirma.', 'There are no miners in this level: payments spread but no block confirms them.');
      return;
    }
    const activeMiners = ledger.mining.miners.filter((miner) => miner.isActive).length;
    reward.textContent = tr(`premio: ${ledger.parameters.reward} + comisiones`, `prize: ${ledger.parameters.reward} + fees`);
    footer.textContent = tr(`${activeMiners} mineros compiten`, `${activeMiners} miners compete`);
    card.title = tr('El próximo bloque: el primer minero que encuentre un hash bajo el objetivo lo sella y cobra el premio.', 'The next block: the first miner to find a hash below the target seals it and collects the prize.');
  }
}
