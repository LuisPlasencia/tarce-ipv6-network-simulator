import { tr } from '../../i18n/language.js';
import { formatInteger } from '../ui/blockchainFormat.js';
import { BALANCE_CHANGE_REASONS } from './ledgerActivityTracker.js';

const MAXIMUM_FLIGHTS_ON_SCREEN = 24;
const FLIGHT_RISE_OFFSET_PX = 30;
const EDGE_MARGIN_PX = 70;

function describeChange({ delta, reason }, coin) {
  const amount = `${delta > 0 ? '+' : '−'}${formatInteger(Math.abs(delta))} ${coin}`;
  switch (reason) {
    case BALANCE_CHANGE_REASONS.REWARD: return `${amount} ${tr('recompensa', 'reward')}`;
    case BALANCE_CHANGE_REASONS.REWARD_LOST: return `${amount} ${tr('bloque huérfano', 'stale block')}`;
    default: return amount;
  }
}

// Balance changes rise from the node they belong to and fade: gold for mining rewards, green for money received,
// red for money paid (amount plus fee) and for rewards lost when a block leaves the best chain
export class MoneyFlightLayer {
  constructor(layerElement, topologyView) {
    this.layer = layerElement;
    this.topologyView = topologyView;
  }

  // Nothing is drawn while the graph is hidden or shrunk to the floating thumbnail
  show(balanceChanges, coin) {
    const width = this.layer.clientWidth;
    if (width === 0 || this.layer.closest('.is-floating')) return;
    for (const change of balanceChanges) {
      if (this.layer.childElementCount >= MAXIMUM_FLIGHTS_ON_SCREEN) return;
      const position = this.topologyView.getRenderedNodePosition(change.terminalId);
      if (!position) continue;
      const flight = document.createElement('span');
      flight.className = `money-flight money-${change.reason}`;
      flight.textContent = describeChange(change, coin);
      flight.style.left = `${Math.min(width - EDGE_MARGIN_PX, Math.max(EDGE_MARGIN_PX, position.x))}px`;
      flight.style.top = `${position.y - FLIGHT_RISE_OFFSET_PX}px`;
      flight.addEventListener('animationend', () => flight.remove());
      this.layer.appendChild(flight);
    }
  }

  clear() {
    this.layer.replaceChildren();
  }
}
