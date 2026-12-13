import { listOverlayNeighbours } from '../chord/overlayNeighbours.js';
import { shortHash } from '../ui/blockchainFormat.js';
import { MESSAGE_TYPES } from '../network/messageCatalog.js';

// Blocks travel as in Bitcoin: INV announces the hash to the neighbours, whoever lacks it asks with GETDATA, BLOCK carries it.
// A block whose parent is unknown waits as an orphan while the peer asks for the parent
export class BlockRelay {
  constructor({ peerNetwork, ledgerPeers, blockStore, tracker, scheduler, onBlockConnected }) {
    this.peerNetwork = peerNetwork;
    this.ledgerPeers = ledgerPeers;
    this.blockStore = blockStore;
    this.tracker = tracker;
    this.scheduler = scheduler;
    this.onBlockConnected = onBlockConnected;
    this.requestedHashesByPeer = new Map();
    this.isBlackHole = () => false;
    peerNetwork.registerHandler('INV', (delivery) => this.handleInventory(delivery));
    peerNetwork.registerHandler('GETDATA', (delivery) => this.handleGetData(delivery));
    peerNetwork.registerHandler('BLOCK', (delivery) => this.handleBlock(delivery));
  }

  requestedBy(peerId) {
    if (!this.requestedHashesByPeer.has(peerId)) this.requestedHashesByPeer.set(peerId, new Set());
    return this.requestedHashesByPeer.get(peerId);
  }

  // A miner (or a peer that has just validated a block) tells its neighbours
  announce(peerId, entry, exceptPeerId = null) {
    const node = this.peerNetwork.chordNodes.get(peerId);
    if (!node || !this.peerNetwork.isOnline(peerId) || this.isBlackHole(peerId)) return;
    for (const neighbour of listOverlayNeighbours(node)) {
      if (neighbour.peerId !== exceptPeerId) {
        this.sendInventory(peerId, neighbour.peerId, entry);
      }
    }
  }

  sendInventory(fromPeerId, toPeerId, entry) {
    this.peerNetwork.send(fromPeerId, toPeerId, 'INV', { hash: entry.block.hash, height: entry.height }, {
      summary: { fields: { type: 'MSG_BLOCK', hash: shortHash(entry.block.hash, 20), height: entry.height } }
    });
  }

  handleInventory({ fromPeerId, toPeerId, payload }) {
    const ledgerPeer = this.ledgerPeers.get(toPeerId);
    const requested = this.requestedBy(toPeerId);
    const isRedundant = ledgerPeer.chainView.knows(payload.hash) || requested.has(payload.hash);
    this.tracker.recordInventory(isRedundant);
    if (!isRedundant) {
      this.requestBlock(toPeerId, fromPeerId, payload.hash);
    }
  }

  requestBlock(peerId, fromPeerId, hash) {
    const requested = this.requestedBy(peerId);
    requested.add(hash);
    this.peerNetwork.send(peerId, fromPeerId, 'GETDATA', { hash }, {
      onFailure: () => requested.delete(hash),
      summary: { fields: { type: 'MSG_BLOCK', hash: shortHash(hash, 20) } }
    });
  }

  handleGetData({ fromPeerId, toPeerId, payload }) {
    const entry = this.blockStore.get(payload.hash);
    if (!entry || this.isBlackHole(toPeerId) || !this.ledgerPeers.get(toPeerId).chainView.knownHashes.has(payload.hash)) return;
    const block = entry.block;
    this.tracker.recordBlockMessage();
    this.peerNetwork.send(toPeerId, fromPeerId, 'BLOCK', { block }, {
      extraBytes: block.transactions.length * MESSAGE_TYPES.BLOCK.perItemBytes,
      summary: {
        fields: {
          hash: shortHash(block.hash, 20),
          height: entry.height,
          previous: shortHash(block.header.previousHash, 20),
          merkle_root: shortHash(block.header.merkleRoot, 20),
          bits: `0x${block.header.bits.toString(16)}`,
          nonce: block.header.nonce,
          transactions: `${block.transactions.length} + coinbase`
        }
      }
    });
  }

  handleBlock({ fromPeerId, toPeerId, payload }) {
    const block = payload.block;
    this.requestedBy(toPeerId).delete(block.hash);
    const result = this.ledgerPeers.get(toPeerId).receiveBlock(block, this.scheduler.now());
    if (result.status === 'orphan' && !this.requestedBy(toPeerId).has(result.missingHash)) {
      this.requestBlock(toPeerId, fromPeerId, result.missingHash);
    }
    for (const entry of result.connected) {
      this.tracker.recordBlockArrival(entry.block.hash, toPeerId, this.scheduler.now());
      this.onBlockConnected(toPeerId, entry);
      this.announce(toPeerId, entry, fromPeerId);
    }
  }
}
