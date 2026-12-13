import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatInteger, formatPercent } from './blockchainFormat.js';
import { syncKeyedChildren } from './keyedList.js';

function createRow() {
  const row = createElement('li', 'earnings-row');
  const name = createElement('span', 'earnings-name');
  name.append(createElement('span', 'earnings-swatch'), createElement('span', 'earnings-peer'));
  const bars = createElement('span', 'earnings-bars');
  for (const kind of ['hashrate', 'blocks']) {
    const bar = createElement('span', `earnings-bar earnings-bar-${kind}`);
    bar.append(createElement('span', 'earnings-bar-fill'), createElement('span', 'earnings-bar-label'));
    bars.appendChild(bar);
  }
  row.append(name, bars, createElement('span', 'earnings-total'), createElement('span', 'earnings-detail'));
  return row;
}

// Who gets paid for securing the chain: each miner's share of the hash rate against its share of the accepted
// blocks, and the coins it has earned (new coins plus fees). Stale blocks earn nothing
export class EarningsBoardView {
  constructor(containerElement, { minerPalette }) {
    this.container = containerElement;
    this.minerPalette = minerPalette;
    this.list = createElement('ul', 'earnings-list');
    this.note = createElement('p', 'panel-hint');
    this.container.replaceChildren(
      createElement('h3', 'builder-title', tr('Quién cobra por asegurar la cadena', 'Who gets paid for securing the chain')),
      createElement('p', 'panel-hint', tr(
        'Cada bloque aceptado paga a su minero monedas nuevas (la recompensa) y las comisiones de sus transacciones. Compara las dos barras: más hash rate da más bloques, pero a la larga; a corto plazo es una lotería.',
        'Each accepted block pays its miner new coins (the reward) and the fees of its transactions. Compare the two bars: more hash rate gives more blocks, but in the long run; in the short run it is a lottery.'
      )),
      this.list,
      this.note
    );
  }

  reset() {
    this.list.replaceChildren();
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    const earningsByPeerId = new Map(ledger.earnings.map((earnings) => [earnings.peerId, earnings]));
    const totalHashrate = ledger.mining.networkHashrate || 1;
    const totalBlocks = Math.max(1, ledger.bestHeight);
    const rows = ledger.mining.miners.map((miner) => ({
      miner,
      earnings: earningsByPeerId.get(miner.peerId) || { blocks: 0, rewards: 0, fees: 0, staleBlocks: 0 }
    }));
    syncKeyedChildren(this.list, rows, {
      keyOf: (row) => row.miner.peerId,
      create: createRow,
      update: (element, { miner, earnings }) => {
        const hashrateShare = miner.isActive ? miner.hashrate / totalHashrate : 0;
        const blockShare = earnings.blocks / totalBlocks;
        element.style.setProperty('--miner-color', this.minerPalette.colorOf(miner.peerId));
        element.classList.toggle('is-idle', !miner.isActive);
        const [name, bars, total, detail] = element.children;
        name.children[1].textContent = miner.peerId;
        this.updateBar(bars.children[0], hashrateShare, tr(`hash rate ${formatPercent(hashrateShare)}`, `hash rate ${formatPercent(hashrateShare)}`));
        this.updateBar(bars.children[1], blockShare, tr(`bloques ${formatPercent(blockShare)}`, `blocks ${formatPercent(blockShare)}`));
        total.textContent = `+${formatInteger(earnings.rewards + earnings.fees)} ${ledger.coin}`;
        const staleText = earnings.staleBlocks > 0 ? tr(` · ${earnings.staleBlocks} ${earnings.staleBlocks === 1 ? 'huérfano' : 'huérfanos'} sin cobrar`, ` · ${earnings.staleBlocks} stale, unpaid`) : '';
        const isOne = earnings.blocks === 1;
        detail.textContent = tr(
          `${earnings.blocks} ${isOne ? 'bloque' : 'bloques'}: ${formatInteger(earnings.rewards)} de recompensa + ${formatInteger(earnings.fees)} de comisiones${staleText}`,
          `${earnings.blocks} ${isOne ? 'block' : 'blocks'}: ${formatInteger(earnings.rewards)} reward + ${formatInteger(earnings.fees)} fees${staleText}`
        );
      }
    });
    const minted = ledger.earnings.reduce((total, earnings) => total + earnings.rewards, 0);
    this.note.textContent = tr(
      `Las monedas nuevas (${formatInteger(minted)} ${ledger.coin} hasta ahora) solo nacen así, en la coinbase de cada bloque. Los nodos completos validan gratis: su premio es poder fiarse de la cadena sin fiarse de nadie.`,
      `New coins (${formatInteger(minted)} ${ledger.coin} so far) are only created this way, in the coinbase of each block. Full nodes validate for free: their reward is being able to trust the chain without trusting anyone.`
    );
  }

  updateBar(bar, share, label) {
    bar.firstChild.style.width = `${Math.min(100, share * 100)}%`;
    bar.lastChild.textContent = label;
  }
}
