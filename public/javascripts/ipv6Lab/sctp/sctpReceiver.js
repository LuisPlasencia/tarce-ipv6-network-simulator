const DELIVERED_HISTORY_LIMIT = 6;

// Receiving side of an association: tracks which TSNs arrived (for SACK gap blocks) and delivers each stream
// in its own SSN order, so a missing message only holds back later messages of the same stream
export class SctpReceiver {
  constructor(streamIds) {
    this.cumulativeTsnAck = null;
    this.receivedTsnsAboveCumulative = new Set();
    this.duplicateTsns = [];
    this.streamStates = new Map(streamIds.map((streamId) => [streamId, { nextSsn: 0, heldBySsn: new Map(), delivered: [] }]));
  }

  start(peerInitialTsn) {
    this.cumulativeTsnAck = peerInitialTsn - 1;
  }

  receiveData(chunk) {
    if (chunk.tsn <= this.cumulativeTsnAck || this.receivedTsnsAboveCumulative.has(chunk.tsn)) {
      this.duplicateTsns.push(chunk.tsn);
      return { isDuplicate: true };
    }
    this.receivedTsnsAboveCumulative.add(chunk.tsn);
    while (this.receivedTsnsAboveCumulative.has(this.cumulativeTsnAck + 1)) {
      this.cumulativeTsnAck += 1;
      this.receivedTsnsAboveCumulative.delete(this.cumulativeTsnAck);
    }
    const streamState = this.streamStates.get(chunk.streamId);
    streamState.heldBySsn.set(chunk.ssn, chunk);
    while (streamState.heldBySsn.has(streamState.nextSsn)) {
      const deliverable = streamState.heldBySsn.get(streamState.nextSsn);
      streamState.heldBySsn.delete(streamState.nextSsn);
      streamState.delivered.push({ ssn: deliverable.ssn, tsn: deliverable.tsn, message: deliverable.message });
      streamState.delivered = streamState.delivered.slice(-DELIVERED_HISTORY_LIMIT);
      streamState.nextSsn += 1;
    }
    return { isDuplicate: false };
  }

  // Gap ack blocks are offsets from the cumulative TSN, as in the SACK chunk
  buildSack() {
    const tsnsAbove = [...this.receivedTsnsAboveCumulative].sort((first, second) => first - second);
    const gapBlocks = [];
    for (const tsn of tsnsAbove) {
      const offset = tsn - this.cumulativeTsnAck;
      const lastBlock = gapBlocks[gapBlocks.length - 1];
      if (lastBlock && lastBlock.end + 1 === offset) {
        lastBlock.end = offset;
      } else {
        gapBlocks.push({ start: offset, end: offset });
      }
    }
    const sack = { cumulativeTsnAck: this.cumulativeTsnAck, gapBlocks, duplicateTsns: this.duplicateTsns };
    this.duplicateTsns = [];
    return sack;
  }

  getSnapshot() {
    return [...this.streamStates.entries()].map(([streamId, state]) => ({
      streamId,
      nextSsn: state.nextSsn,
      delivered: [...state.delivered],
      held: [...state.heldBySsn.values()].map((chunk) => ({ ssn: chunk.ssn, tsn: chunk.tsn, message: chunk.message }))
    }));
  }
}
