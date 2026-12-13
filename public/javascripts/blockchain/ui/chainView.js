import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { shortHash } from './blockchainFormat.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const COLUMN_WIDTH = 118;
const ROW_HEIGHT = 86;
const BLOCK_WIDTH = 98;
const BLOCK_HEIGHT = 68;
const MARGIN = 14;

function svgElement(tagName, attributes = {}, text = null) {
  const element = document.createElementNS(SVG_NAMESPACE, tagName);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  if (text !== null) element.textContent = text;
  return element;
}

// Rows: the chosen peer's main chain on top; blocks of other branches (forks) below
function assignRows(blocks, mainChainHashes) {
  const rowByHash = new Map();
  const byHeight = new Map();
  for (const block of blocks) {
    const list = byHeight.get(block.height) || [];
    list.push(block);
    byHeight.set(block.height, list);
  }
  for (const list of byHeight.values()) {
    list.sort((first, second) => Number(mainChainHashes.has(second.hash)) - Number(mainChainHashes.has(first.hash)) || first.foundAt - second.foundAt);
    list.forEach((block, index) => rowByHash.set(block.hash, index));
  }
  return rowByHash;
}

// The block tree as the chosen peer sees it: main chain, stale branches and blocks it has not received yet
export class ChainView {
  constructor({ summaryElement, treeElement, onBlockSelected }) {
    this.summaryElement = summaryElement;
    this.treeElement = treeElement;
    this.onBlockSelected = onBlockSelected;
    this.selectedHash = null;
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    const focus = ledger.focus;
    const mainChainHashes = new Set(focus ? focus.mainChainHashes : []);
    const onlineCount = snapshot.peers.filter((peer) => peer.isOnline).length;
    // Redrawing would swallow a click in progress, so the tree is only rebuilt when something in it changes
    const signature = JSON.stringify([focus?.peerId, focus?.tipHash, onlineCount, ledger.peerTips.map((tip) => tip.tipHash), ledger.blocks.map((block) => `${block.hash}${block.holderCount}${block.isKnownByFocus}`), this.selectedHash]);
    if (signature === this.renderedSignature) {
      return;
    }
    this.renderedSignature = signature;
    const tipCounts = new Map();
    for (const tip of ledger.peerTips) tipCounts.set(tip.tipHash, (tipCounts.get(tip.tipHash) || 0) + 1);
    const agreeing = tipCounts.get(ledger.bestTipHash) || 0;
    this.summaryElement.textContent = tr(
      `Altura máxima ${ledger.bestHeight}. ${agreeing} de ${onlineCount} peers tienen ese bloque como punta${focus ? `; vista de ${focus.peerId}` : ''}.`,
      `Highest block ${ledger.bestHeight}. ${agreeing} of ${onlineCount} peers have that block as their tip${focus ? `; view of ${focus.peerId}` : ''}.`
    );
    const blocks = ledger.blocks;
    const minimumHeight = Math.min(...blocks.map((block) => block.height));
    const rowByHash = assignRows(blocks, mainChainHashes);
    const rowCount = Math.max(1, ...[...rowByHash.values()].map((row) => row + 1));
    const columnCount = ledger.bestHeight - minimumHeight + 1;
    const width = MARGIN * 2 + columnCount * COLUMN_WIDTH;
    const height = MARGIN * 2 + rowCount * ROW_HEIGHT;
    const svg = svgElement('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chain-tree-svg', width, height, role: 'img', 'aria-label': tr('Árbol de bloques', 'Block tree') });
    const positionOf = (block) => ({
      x: MARGIN + (block.height - minimumHeight) * COLUMN_WIDTH,
      y: MARGIN + rowByHash.get(block.hash) * ROW_HEIGHT
    });
    const blockByHash = new Map(blocks.map((block) => [block.hash, block]));
    for (const block of blocks) {
      const parent = blockByHash.get(block.parentHash);
      if (!parent) continue;
      const from = positionOf(parent);
      const to = positionOf(block);
      svg.appendChild(svgElement('path', { d: `M ${from.x + BLOCK_WIDTH} ${from.y + BLOCK_HEIGHT / 2} C ${from.x + BLOCK_WIDTH + 10} ${from.y + BLOCK_HEIGHT / 2}, ${to.x - 10} ${to.y + BLOCK_HEIGHT / 2}, ${to.x} ${to.y + BLOCK_HEIGHT / 2}`, class: 'chain-link' }));
    }
    for (const block of blocks) {
      const { x, y } = positionOf(block);
      const isMain = mainChainHashes.has(block.hash);
      const state = isMain ? 'is-main' : block.isKnownByFocus ? 'is-stale' : 'is-unknown';
      const group = svgElement('g', { class: `chain-block ${state}${block.hash === this.selectedHash ? ' is-selected' : ''}`, tabindex: '0', role: 'button' });
      group.appendChild(svgElement('title', {}, `${block.hash}`));
      group.appendChild(svgElement('rect', { x, y, width: BLOCK_WIDTH, height: BLOCK_HEIGHT, rx: 6 }));
      group.appendChild(svgElement('text', { x: x + 8, y: y + 16, class: 'chain-block-height' }, `#${block.height}`));
      group.appendChild(svgElement('text', { x: x + 8, y: y + 31, class: 'chain-block-line' }, block.minerPeerId ? `${block.minerPeerId} · ${block.transactionCount} tx` : tr('génesis', 'genesis')));
      group.appendChild(svgElement('text', { x: x + 8, y: y + 45, class: 'chain-block-line' }, shortHash(block.hash, 8)));
      group.appendChild(svgElement('text', { x: x + 8, y: y + 59, class: 'chain-block-line' }, tr(`${block.holderCount}/${onlineCount} peers`, `${block.holderCount}/${onlineCount} peers`)));
      const select = () => {
        this.selectedHash = block.hash;
        this.renderedSignature = null;
        this.onBlockSelected(block.hash);
        this.render(snapshot);
      };
      group.addEventListener('click', select);
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select();
        }
      });
      svg.appendChild(group);
    }
    const scroller = createElement('div', 'chain-tree-scroll');
    scroller.appendChild(svg);
    const previousScroll = this.treeElement.firstChild?.scrollLeft;
    this.treeElement.replaceChildren(scroller);
    scroller.scrollLeft = previousScroll ?? scroller.scrollWidth;
    if (previousScroll === undefined || previousScroll + scroller.clientWidth >= scroller.scrollWidth - COLUMN_WIDTH * 1.5) {
      scroller.scrollLeft = scroller.scrollWidth;
    }
  }
}
