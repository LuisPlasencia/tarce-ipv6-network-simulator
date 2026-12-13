// What one peer knows of the chain: the valid blocks it has received, blocks waiting for their parent and its tip.
// The tip is the block with most accumulated work; on a tie the one seen first stays
export class PeerChainView {
  constructor(blockStore) {
    this.blockStore = blockStore;
    this.knownHashes = new Set([blockStore.genesisEntry.block.hash]);
    this.receivedAtByHash = new Map([[blockStore.genesisEntry.block.hash, 0]]);
    this.orphansByParentHash = new Map();
    this.tipHash = blockStore.genesisEntry.block.hash;
  }

  knows(hash) {
    return this.knownHashes.has(hash) || [...this.orphansByParentHash.values()].some((blocks) => blocks.some((block) => block.hash === hash));
  }

  tipEntry() {
    return this.blockStore.get(this.tipHash);
  }

  // Result: status added | orphan | duplicate | invalid, the blocks connected now and the tip change (with reorg)
  receive(block, receivedAt) {
    if (this.knows(block.hash)) {
      return { status: 'duplicate', connected: [] };
    }
    if (!this.knownHashes.has(block.header.previousHash)) {
      const waiting = this.orphansByParentHash.get(block.header.previousHash) || [];
      waiting.push(block);
      this.orphansByParentHash.set(block.header.previousHash, waiting);
      return { status: 'orphan', missingHash: block.header.previousHash, connected: [] };
    }
    const { entry, rejection } = this.blockStore.validate(block);
    if (rejection) {
      return { status: 'invalid', rejection, connected: [] };
    }
    const connected = [];
    this.connect(entry, receivedAt, connected);
    const tipChange = this.updateTip(connected);
    return { status: 'added', connected, tipChange };
  }

  connect(entry, receivedAt, connected) {
    this.knownHashes.add(entry.block.hash);
    this.receivedAtByHash.set(entry.block.hash, receivedAt);
    connected.push(entry);
    const waiting = this.orphansByParentHash.get(entry.block.hash) || [];
    this.orphansByParentHash.delete(entry.block.hash);
    for (const child of waiting) {
      const result = this.blockStore.validate(child);
      if (result.entry) {
        this.connect(result.entry, receivedAt, connected);
      }
    }
  }

  updateTip(connectedEntries) {
    const currentTip = this.tipEntry();
    let bestEntry = currentTip;
    for (const entry of connectedEntries) {
      if (entry.totalWork > bestEntry.totalWork) {
        bestEntry = entry;
      }
    }
    if (bestEntry === currentTip) {
      return null;
    }
    const { disconnected, connectedPath } = this.findReorgPath(currentTip, bestEntry);
    this.tipHash = bestEntry.block.hash;
    return { previousTip: currentTip, newTip: bestEntry, disconnected, connectedPath };
  }

  // Blocks that leave the main chain and blocks that join it, from the common ancestor
  findReorgPath(oldTip, newTip) {
    const disconnected = [];
    const connectedPath = [];
    let oldCursor = oldTip;
    let newCursor = newTip;
    while (oldCursor.block.hash !== newCursor.block.hash) {
      if (newCursor.height >= oldCursor.height) {
        connectedPath.unshift(newCursor);
        newCursor = this.blockStore.get(newCursor.parentHash);
      } else {
        disconnected.push(oldCursor);
        oldCursor = this.blockStore.get(oldCursor.parentHash);
      }
    }
    return { disconnected, connectedPath };
  }

  mainChainHashes(depth) {
    const hashes = new Set();
    let cursor = this.tipEntry();
    for (let index = 0; cursor && index < depth; index += 1) {
      hashes.add(cursor.block.hash);
      cursor = this.blockStore.get(cursor.parentHash);
    }
    return hashes;
  }

  confirmationsOf(hash) {
    const entry = this.blockStore.get(hash);
    const tip = this.tipEntry();
    if (!entry || !this.mainChainHashes(tip.height - entry.height + 1).has(hash)) {
      return 0;
    }
    return tip.height - entry.height + 1;
  }
}
