import { PeerChainView } from '../ledger/peerChainView.js';
import { Mempool } from '../ledger/mempool.js';

// The BLKacademica node of one peer: its view of the chain and its mempool, kept consistent when the tip changes
export class LedgerPeer {
  constructor(peerId, blockStore, onTipChanged) {
    this.peerId = peerId;
    this.chainView = new PeerChainView(blockStore);
    this.mempool = new Mempool();
    this.onTipChanged = onTipChanged;
  }

  tipEntry() {
    return this.chainView.tipEntry();
  }

  tipState() {
    return this.chainView.tipEntry().state;
  }

  receiveBlock(block, now) {
    const result = this.chainView.receive(block, now);
    if (result.tipChange) {
      this.applyTipChange(result.tipChange, now);
    }
    return result;
  }

  // Transactions of blocks that leave the main chain go back to the mempool unless the new chain already has them
  applyTipChange(tipChange, now) {
    const state = this.tipState();
    for (const entry of tipChange.disconnected) {
      for (const transaction of entry.block.transactions) {
        this.mempool.accept(transaction, state, now);
      }
    }
    this.mempool.reconcile(state);
    this.onTipChanged(this.peerId, tipChange);
  }
}

export class LedgerPeerDirectory {
  constructor(blockStore, onTipChanged) {
    this.blockStore = blockStore;
    this.onTipChanged = onTipChanged;
    this.ledgerPeerById = new Map();
  }

  get(peerId) {
    if (!this.ledgerPeerById.has(peerId)) {
      this.ledgerPeerById.set(peerId, new LedgerPeer(peerId, this.blockStore, this.onTipChanged));
    }
    return this.ledgerPeerById.get(peerId);
  }

  all() {
    return [...this.ledgerPeerById.values()];
  }
}
