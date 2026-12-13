const MAXIMUM_TRACES = 12;

function keepRecent(map) {
  while (map.size > MAXIMUM_TRACES) {
    map.delete(map.keys().next().value);
  }
}

function spreadMilliseconds(startedAt, arrivalTimes, share) {
  if (arrivalTimes.length === 0) return null;
  const sorted = arrivalTimes.slice().sort((first, second) => first - second);
  const index = Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1);
  return (sorted[index] - startedAt) * 1000;
}

// How far each transaction and block got, how fast and with how many messages (and how many were redundant)
export class PropagationTracker {
  constructor() {
    this.transactionTraceById = new Map();
    this.blockTraceByHash = new Map();
    this.blockDelayTotalSeconds = 0;
    this.blockDelaySamples = 0;
    this.counters = { transactionMessages: 0, duplicateTransactions: 0, inventoryMessages: 0, redundantInventory: 0, blockMessages: 0, conflicts: 0, invalidSignatures: 0 };
  }

  startTransaction(transaction, { originPeerId, clientTerminalId, startedAt, kind }) {
    this.transactionTraceById.set(transaction.txid, {
      txid: transaction.txid,
      from: transaction.from,
      to: transaction.to,
      amount: transaction.amount,
      fee: transaction.fee,
      nonce: transaction.nonce,
      originPeerId,
      clientTerminalId,
      kind,
      startedAt,
      arrivals: new Map(),
      messages: 0,
      duplicates: 0,
      refusals: new Map(),
      httpStatus: null
    });
    keepRecent(this.transactionTraceById);
  }

  recordTransactionMessage(txid) {
    this.counters.transactionMessages += 1;
    const trace = this.transactionTraceById.get(txid);
    if (trace) trace.messages += 1;
  }

  recordTransactionVerdict(txid, peerId, verdict, time) {
    const trace = this.transactionTraceById.get(txid);
    if (verdict === 'duplicate') this.counters.duplicateTransactions += 1;
    if (verdict === 'double-spend-conflict') this.counters.conflicts += 1;
    if (verdict === 'invalid-signature') this.counters.invalidSignatures += 1;
    if (!trace) return;
    if (verdict === 'accepted') trace.arrivals.set(peerId, time);
    else if (verdict === 'duplicate') trace.duplicates += 1;
    else trace.refusals.set(peerId, verdict);
  }

  recordHttpStatus(txid, status) {
    const trace = this.transactionTraceById.get(txid);
    if (trace) trace.httpStatus = status;
  }

  startBlock(block, time) {
    this.blockTraceByHash.set(block.hash, { hash: block.hash, height: block.height, minerPeerId: block.minerPeerId, foundAt: time, arrivals: new Map([[block.minerPeerId, time]]) });
    keepRecent(this.blockTraceByHash);
  }

  recordBlockArrival(hash, peerId, time) {
    const trace = this.blockTraceByHash.get(hash);
    if (trace && !trace.arrivals.has(peerId)) {
      trace.arrivals.set(peerId, time);
      this.blockDelayTotalSeconds += time - trace.foundAt;
      this.blockDelaySamples += 1;
    }
  }

  // τ: mean time from a block being found to a peer having it
  meanBlockDelaySeconds() {
    return this.blockDelaySamples > 0 ? this.blockDelayTotalSeconds / this.blockDelaySamples : null;
  }

  recordInventory(isRedundant) {
    this.counters.inventoryMessages += 1;
    if (isRedundant) this.counters.redundantInventory += 1;
  }

  recordBlockMessage() {
    this.counters.blockMessages += 1;
  }

  describeTransactions() {
    return [...this.transactionTraceById.values()].map(({ arrivals, refusals, ...trace }) => ({
      ...trace,
      reachedPeerIds: [...arrivals.keys()],
      refusals: Object.fromEntries(refusals),
      spreadHalfMs: spreadMilliseconds(trace.startedAt, [...arrivals.values()], 0.5),
      spreadAllMs: spreadMilliseconds(trace.startedAt, [...arrivals.values()], 1)
    }));
  }

  describeBlocks() {
    return [...this.blockTraceByHash.values()].map(({ arrivals, ...trace }) => ({
      ...trace,
      reachedCount: arrivals.size,
      spreadHalfMs: spreadMilliseconds(trace.foundAt, [...arrivals.values()], 0.5),
      spreadAllMs: spreadMilliseconds(trace.foundAt, [...arrivals.values()], 1)
    }));
  }
}
