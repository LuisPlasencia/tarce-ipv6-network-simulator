import { TRANSACTION_REJECTIONS } from './transaction.js';

const MAXIMUM_RECENT_CONFLICTS = 8;

// Transactions a peer has accepted but no block of its chain includes yet. First seen wins: a second transaction
// with the same sender and nonce is a double spend and is refused
export class Mempool {
  constructor() {
    this.entryByTxid = new Map();
    this.txidBySenderNonce = new Map();
    this.recentConflicts = [];
  }

  static senderNonceKey(transaction) {
    return `${transaction.from}:${transaction.nonce}`;
  }

  has(txid) {
    return this.entryByTxid.has(txid);
  }

  pendingOutflow(address) {
    let total = 0;
    for (const { transaction } of this.entryByTxid.values()) {
      if (transaction.from === address) total += transaction.amount + transaction.fee;
    }
    return total;
  }

  pendingCount(address, confirmedNonce) {
    let count = 0;
    for (const { transaction } of this.entryByTxid.values()) {
      if (transaction.from === address && transaction.nonce >= confirmedNonce) count += 1;
    }
    return count;
  }

  // Returns 'accepted', 'duplicate' or a rejection reason; the state is that of the peer's tip
  accept(transaction, state, receivedAt) {
    if (this.entryByTxid.has(transaction.txid)) {
      return 'duplicate';
    }
    const sender = state.get(transaction.from);
    if (transaction.nonce < sender.nonce) {
      return TRANSACTION_REJECTIONS.NONCE_USED;
    }
    const existingTxid = this.txidBySenderNonce.get(Mempool.senderNonceKey(transaction));
    if (existingTxid) {
      this.recordConflict(existingTxid, transaction.txid, receivedAt);
      return TRANSACTION_REJECTIONS.CONFLICT;
    }
    if (sender.balance - this.pendingOutflow(transaction.from) < transaction.amount + transaction.fee) {
      return TRANSACTION_REJECTIONS.FUNDS;
    }
    this.entryByTxid.set(transaction.txid, { transaction, receivedAt });
    this.txidBySenderNonce.set(Mempool.senderNonceKey(transaction), transaction.txid);
    return 'accepted';
  }

  recordConflict(keptTxid, refusedTxid, time) {
    this.recentConflicts.push({ keptTxid, refusedTxid, time });
    if (this.recentConflicts.length > MAXIMUM_RECENT_CONFLICTS) {
      this.recentConflicts.shift();
    }
  }

  remove(txid) {
    const entry = this.entryByTxid.get(txid);
    if (!entry) return;
    this.entryByTxid.delete(txid);
    const key = Mempool.senderNonceKey(entry.transaction);
    if (this.txidBySenderNonce.get(key) === txid) {
      this.txidBySenderNonce.delete(key);
    }
  }

  // After the tip changes: drop what the new chain includes and what can never be valid (nonce already used)
  reconcile(state) {
    for (const [txid, { transaction }] of [...this.entryByTxid]) {
      if (transaction.nonce < state.get(transaction.from).nonce) {
        this.remove(txid);
      }
    }
  }

  // Per sender, only the next nonces in order can enter; among senders, the highest fee goes first
  selectForBlock(state, maximumCount) {
    const queueBySender = new Map();
    for (const { transaction } of this.entryByTxid.values()) {
      const queue = queueBySender.get(transaction.from) || [];
      queue.push(transaction);
      queueBySender.set(transaction.from, queue);
    }
    for (const queue of queueBySender.values()) {
      queue.sort((first, second) => first.nonce - second.nonce);
    }
    const workingState = state.clone();
    const selected = [];
    while (selected.length < maximumCount) {
      let best = null;
      for (const queue of queueBySender.values()) {
        const candidate = queue[0];
        if (candidate && workingState.check(candidate) === null && (!best || candidate.fee > best.fee)) {
          best = candidate;
        }
      }
      if (!best) break;
      queueBySender.get(best.from).shift();
      workingState.apply(best);
      selected.push(best);
    }
    return selected;
  }

  clear() {
    this.entryByTxid.clear();
    this.txidBySenderNonce.clear();
  }

  list() {
    return [...this.entryByTxid.values()];
  }
}
