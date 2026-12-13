import { planChordBroadcast, listOverlayNeighbours } from '../chord/overlayNeighbours.js';
import { shortHash } from '../ui/blockchainFormat.js';

export const BROADCAST_MODES = { CHORD: 'chord', GOSSIP: 'gossip' };
const GOSSIP_FANOUT = 3;

export function describeTransactionFields(transaction, extraFields = {}) {
  return {
    txid: shortHash(transaction.txid, 16),
    from: shortHash(transaction.from, 12),
    to: shortHash(transaction.to, 12),
    amount: transaction.amount,
    fee: transaction.fee,
    nonce: transaction.nonce,
    signature: `r=${shortHash(transaction.signature.r, 10)} s=${shortHash(transaction.signature.s, 10)}`,
    ...extraFields
  };
}

// A peer that accepts a transaction into its mempool passes it on: over the fingers (El-Ansary) or by gossip
export class TransactionRelay {
  constructor({ peerNetwork, ledgerPeers, verifier, tracker, random, scheduler }) {
    this.peerNetwork = peerNetwork;
    this.ledgerPeers = ledgerPeers;
    this.verifier = verifier;
    this.tracker = tracker;
    this.random = random;
    this.scheduler = scheduler;
    this.mode = BROADCAST_MODES.CHORD;
    this.isBlackHole = () => false;
    peerNetwork.registerHandler('TX', (delivery) => this.handleTransaction(delivery));
  }

  setMode(mode) {
    this.mode = mode;
  }

  // The first peer: it checks the transaction and, if it accepts it, starts the broadcast
  originate(peerId, transaction) {
    const verdict = this.judge(peerId, transaction);
    if (verdict === 'accepted') {
      this.forward(peerId, transaction, { limit: this.peerNetwork.chordNodes.get(peerId).chordId, receivedFrom: null });
    }
    return verdict;
  }

  judge(peerId, transaction) {
    const now = this.scheduler.now();
    const verdict = this.verifier.isValid(transaction) ? this.ledgerPeers.get(peerId).mempool.accept(transaction, this.ledgerPeers.get(peerId).tipState(), now) : 'invalid-signature';
    this.tracker.recordTransactionVerdict(transaction.txid, peerId, verdict, now);
    return verdict;
  }

  // A malicious peer (black hole) takes the transaction and passes it to nobody
  handleTransaction({ fromPeerId, toPeerId, payload }) {
    if (this.judge(toPeerId, payload.transaction) === 'accepted' && !this.isBlackHole(toPeerId)) {
      this.forward(toPeerId, payload.transaction, { limit: payload.limit, receivedFrom: fromPeerId });
    }
  }

  forward(peerId, transaction, { limit, receivedFrom }) {
    const node = this.peerNetwork.chordNodes.get(peerId);
    if (!node) return;
    if (this.mode === BROADCAST_MODES.CHORD) {
      for (const { peer, limit: delegatedLimit } of planChordBroadcast(node, limit)) {
        this.sendTransaction(peerId, peer.peerId, transaction, delegatedLimit);
      }
      return;
    }
    const candidates = listOverlayNeighbours(node).filter((reference) => reference.peerId !== receivedFrom);
    for (let count = 0; count < GOSSIP_FANOUT && candidates.length > 0; count += 1) {
      const chosen = candidates.splice(Math.floor(this.random.next() * candidates.length), 1)[0];
      this.sendTransaction(peerId, chosen.peerId, transaction, null);
    }
  }

  sendTransaction(fromPeerId, toPeerId, transaction, limit) {
    this.tracker.recordTransactionMessage(transaction.txid);
    const limitField = limit === null ? {} : { limit: `#${limit}` };
    this.peerNetwork.send(fromPeerId, toPeerId, 'TX', { transaction, limit }, {
      summary: { fields: describeTransactionFields(transaction, limitField) }
    });
  }
}
