import { FAST_RETRANSMIT_MISS_INDICATIONS, MAXIMUM_CHUNKS_PER_PACKET, NGAP_MESSAGE_BYTES, NGAP_PAYLOAD_PROTOCOL_IDENTIFIER } from './sctpCatalog.js';

// Sending side: assigns TSN (association-wide) and SSN (per stream), keeps unacknowledged chunks and decides
// what to retransmit after a SACK reports gaps or a retransmission timer expires
export class SctpSender {
  constructor(streamIds) {
    this.nextTsn = null;
    this.queueByStream = new Map(streamIds.map((streamId) => [streamId, []]));
    this.nextSsnByStream = new Map(streamIds.map((streamId) => [streamId, 0]));
    this.outstandingByTsn = new Map();
    this.fastRetransmitTsns = new Set();
  }

  start(initialTsn) {
    this.nextTsn = initialTsn;
  }

  enqueue(streamId, message) {
    this.queueByStream.get(streamId).push(message);
  }

  hasQueuedData() {
    return [...this.queueByStream.values()].some((queue) => queue.length > 0);
  }

  hasOutstandingData() {
    return this.outstandingByTsn.size > 0;
  }

  // Bundling: one chunk per stream with queued messages, up to the per-packet limit
  takeNewChunks(availableSlots, tick, pathIndex) {
    const chunks = [];
    for (const [streamId, queue] of this.queueByStream) {
      if (chunks.length >= Math.min(availableSlots, MAXIMUM_CHUNKS_PER_PACKET) || queue.length === 0) {
        continue;
      }
      const message = queue.shift();
      const ssn = this.nextSsnByStream.get(streamId);
      this.nextSsnByStream.set(streamId, ssn + 1);
      const chunk = {
        type: 'DATA',
        tsn: this.nextTsn++,
        streamId,
        ssn,
        payloadProtocolIdentifier: NGAP_PAYLOAD_PROTOCOL_IDENTIFIER,
        message,
        payloadBytes: NGAP_MESSAGE_BYTES[message] || 64,
        isRetransmission: false
      };
      this.outstandingByTsn.set(chunk.tsn, { chunk, lastSentTick: tick, pathIndex, missIndications: 0, retransmissions: 0 });
      chunks.push(chunk);
    }
    return chunks;
  }

  // Applies a SACK: removes acknowledged chunks and counts how often each missing TSN was reported missing
  handleSack(sack) {
    const highestGapTsn = sack.gapBlocks.length > 0 ? sack.cumulativeTsnAck + sack.gapBlocks[sack.gapBlocks.length - 1].end : sack.cumulativeTsnAck;
    const isInGap = (tsn) => sack.gapBlocks.some((block) => tsn >= sack.cumulativeTsnAck + block.start && tsn <= sack.cumulativeTsnAck + block.end);
    let acknowledgedCount = 0;
    for (const [tsn, entry] of [...this.outstandingByTsn]) {
      if (tsn <= sack.cumulativeTsnAck || isInGap(tsn)) {
        this.outstandingByTsn.delete(tsn);
        this.fastRetransmitTsns.delete(tsn);
        acknowledgedCount += 1;
      } else if (tsn < highestGapTsn) {
        entry.missIndications += 1;
        if (entry.missIndications === FAST_RETRANSMIT_MISS_INDICATIONS) {
          this.fastRetransmitTsns.add(tsn);
        }
      }
    }
    return { acknowledgedCount };
  }

  takeFastRetransmissions(tick, pathIndex) {
    const chunks = [];
    for (const tsn of [...this.fastRetransmitTsns].slice(0, MAXIMUM_CHUNKS_PER_PACKET)) {
      const entry = this.outstandingByTsn.get(tsn);
      this.fastRetransmitTsns.delete(tsn);
      if (entry) {
        chunks.push(this.markRetransmitted(entry, tick, pathIndex));
      }
    }
    return chunks;
  }

  findOldestOutstanding() {
    let oldest = null;
    for (const entry of this.outstandingByTsn.values()) {
      if (!oldest || entry.lastSentTick < oldest.lastSentTick) {
        oldest = entry;
      }
    }
    return oldest;
  }

  takeTimeoutRetransmissions(tick, pathIndex) {
    return [...this.outstandingByTsn.values()]
      .sort((first, second) => first.chunk.tsn - second.chunk.tsn)
      .slice(0, MAXIMUM_CHUNKS_PER_PACKET)
      .map((entry) => this.markRetransmitted(entry, tick, pathIndex));
  }

  markRetransmitted(entry, tick, pathIndex) {
    entry.lastSentTick = tick;
    entry.pathIndex = pathIndex;
    entry.retransmissions += 1;
    entry.missIndications = 0;
    return { ...entry.chunk, isRetransmission: true };
  }

  getSnapshot() {
    return {
      nextTsn: this.nextTsn,
      queuedMessages: [...this.queueByStream.values()].reduce((total, queue) => total + queue.length, 0),
      outstanding: [...this.outstandingByTsn.values()]
        .sort((first, second) => first.chunk.tsn - second.chunk.tsn)
        .map((entry) => ({
          tsn: entry.chunk.tsn,
          streamId: entry.chunk.streamId,
          ssn: entry.chunk.ssn,
          message: entry.chunk.message,
          retransmissions: entry.retransmissions,
          missIndications: entry.missIndications
        }))
    };
  }
}
