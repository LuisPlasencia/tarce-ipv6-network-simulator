// Which pairs of peers already have a QUIC connection: the first message between two peers pays the 1-RTT handshake
export class QuicSessions {
  constructor() {
    this.establishedPairs = new Set();
  }

  pairKey(firstPeerId, secondPeerId) {
    return firstPeerId < secondPeerId ? `${firstPeerId}|${secondPeerId}` : `${secondPeerId}|${firstPeerId}`;
  }

  isEstablished(firstPeerId, secondPeerId) {
    return this.establishedPairs.has(this.pairKey(firstPeerId, secondPeerId));
  }

  establish(firstPeerId, secondPeerId) {
    this.establishedPairs.add(this.pairKey(firstPeerId, secondPeerId));
  }

  // A peer that leaves or fails loses all its connections
  closeAllOf(peerId) {
    for (const key of [...this.establishedPairs]) {
      if (key.split('|').includes(peerId)) {
        this.establishedPairs.delete(key);
      }
    }
  }

  count() {
    return this.establishedPairs.size;
  }
}
