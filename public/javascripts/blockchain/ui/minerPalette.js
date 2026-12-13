// Each miner keeps one colour everywhere (chain, graph, earnings), assigned in the fixed order of the miner list
const MINER_COLORS = ['#2F5BEA', '#0B8F84', '#8648C9', '#D2691E', '#B5476F', '#5B6B7C'];
const ATTACKER_COLOR = '#C62828';
const UNKNOWN_MINER_COLOR = '#9AA9BA';

export class MinerPalette {
  constructor() {
    this.colorByPeerId = new Map();
    this.attackerPeerIds = new Set();
  }

  update(ledger) {
    if (!ledger) return;
    this.attackerPeerIds = new Set(ledger.attack ? [ledger.attack.attackerPeerId] : []);
    for (const miner of ledger.mining.miners) {
      if (!this.colorByPeerId.has(miner.peerId) && !this.attackerPeerIds.has(miner.peerId)) {
        this.colorByPeerId.set(miner.peerId, MINER_COLORS[this.colorByPeerId.size % MINER_COLORS.length]);
      }
    }
  }

  colorOf(peerId) {
    if (this.attackerPeerIds.has(peerId)) return ATTACKER_COLOR;
    return this.colorByPeerId.get(peerId) || UNKNOWN_MINER_COLOR;
  }

  reset() {
    this.colorByPeerId.clear();
    this.attackerPeerIds.clear();
  }
}
