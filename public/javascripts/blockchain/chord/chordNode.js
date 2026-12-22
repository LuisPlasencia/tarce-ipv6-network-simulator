import { RING_BITS, isInOpenInterval, isInHalfOpenInterval, fingerStart } from './chordIdentifiers.js';

export const SUCCESSOR_LIST_LENGTH = 3;

export const CHORD_MESSAGES = {
  FIND_SUCCESSOR: 'FIND_SUCCESSOR',
  SUCCESSOR_FOUND: 'SUCCESSOR_FOUND',
  GET_PREDECESSOR: 'GET_PREDECESSOR',
  PREDECESSOR_REPLY: 'PREDECESSOR_REPLY',
  NOTIFY: 'NOTIFY',
  PING: 'PING',
  PONG: 'PONG',
  LEAVE: 'LEAVE'
};

export const LOOKUP_PURPOSES = { JOIN: 'join', FINGER: 'finger', USER: 'user' };

// Periods of the maintenance tasks in simulated seconds (each node adds a little jitter)
export const MAINTENANCE_PERIODS = { stabilize: 1, fixFingers: 0.5, checkPredecessor: 2 };

function reference(peer) {
  return peer ? { peerId: peer.peerId, chordId: peer.chordId } : null;
}

// State and rules of one Chord peer (Stoica et al., 2001). It never sends by itself: it asks the context
// (the engine) to send messages and to schedule timers, so the same code runs in the Worker and in Node tests
export class ChordNode {
  constructor({ peerId, chordId, context }) {
    this.peerId = peerId;
    this.chordId = chordId;
    this.context = context;
    this.self = { peerId, chordId };
    this.predecessor = null;
    this.successorList = [this.self];
    this.fingers = Array.from({ length: RING_BITS }, (unused, index) => ({ start: fingerStart(chordId, index), node: null }));
    this.nextFingerToFix = 0;
    this.isJoined = false;
    this.pendingLookups = new Map();
  }

  get successor() {
    return this.successorList[0];
  }

  // Ring built from global knowledge, used to start a level with an already stable overlay
  adoptIdealState({ predecessor, successorList, fingerNodes }) {
    this.predecessor = reference(predecessor);
    this.successorList = successorList.map(reference);
    fingerNodes.forEach((node, index) => { this.fingers[index].node = reference(node); });
    this.isJoined = true;
  }

  createRing() {
    this.predecessor = null;
    this.successorList = [this.self];
    this.isJoined = true;
  }

  join(bootstrapPeer) {
    this.predecessor = null;
    this.successorList = [this.self];
    this.isJoined = false;
    this.startLookup(this.chordId, LOOKUP_PURPOSES.JOIN, { viaPeer: bootstrapPeer });
  }

  // Graceful departure: neighbours are told who replaces this node so the ring heals at once
  leave() {
    if (this.predecessor && this.predecessor.peerId !== this.peerId) {
      this.context.send(this.predecessor.peerId, CHORD_MESSAGES.LEAVE, { leaving: this.self, newSuccessorList: this.successorList });
    }
    if (this.successor.peerId !== this.peerId) {
      this.context.send(this.successor.peerId, CHORD_MESSAGES.LEAVE, { leaving: this.self, newPredecessor: this.predecessor });
    }
    this.isJoined = false;
  }

  knownPeers() {
    const peers = [...this.successorList, ...this.fingers.map((finger) => finger.node)];
    return peers.filter((peer) => peer && peer.peerId !== this.peerId);
  }

  // The known peer that gets closest to the key without passing it (fingers and successor list, highest first)
  closestPrecedingPeer(key, excludedPeerIds = new Set()) {
    const candidates = this.knownPeers().filter((peer) => !excludedPeerIds.has(peer.peerId) && isInOpenInterval(peer.chordId, this.chordId, key));
    let best = null;
    for (const candidate of candidates) {
      if (!best || isInOpenInterval(best.chordId, this.chordId, candidate.chordId)) {
        best = candidate;
      }
    }
    return best;
  }

  startLookup(key, purpose, { viaPeer = null, lookupId = this.context.nextLookupId(), fingerIndex = null } = {}) {
    this.pendingLookups.set(lookupId, { key, purpose, fingerIndex, startedAt: this.context.now() });
    const request = { key, origin: this.self, lookupId, purpose, hopCount: 0 };
    if (viaPeer) {
      this.context.send(viaPeer.peerId, CHORD_MESSAGES.FIND_SUCCESSOR, request);
    } else {
      this.handleFindSuccessor(request);
    }
    return lookupId;
  }

  handleFindSuccessor(request, excludedPeerIds = new Set()) {
    if (this.successor.peerId === this.peerId || isInHalfOpenInterval(request.key, this.chordId, this.successor.chordId)) {
      const owner = this.successor.peerId === this.peerId ? this.self : this.successor;
      this.reply(request, owner);
      return;
    }
    const nextPeer = this.closestPrecedingPeer(request.key, excludedPeerIds) || this.successor;
    if (nextPeer.peerId === this.peerId) {
      this.reply(request, this.self);
      return;
    }
    this.context.send(nextPeer.peerId, CHORD_MESSAGES.FIND_SUCCESSOR, { ...request, hopCount: request.hopCount + 1 }, {
      onFailure: () => {
        this.forgetPeer(nextPeer.peerId);
        excludedPeerIds.add(nextPeer.peerId);
        this.handleFindSuccessor(request, excludedPeerIds);
      }
    });
  }

  reply(request, owner) {
    const answer = { lookupId: request.lookupId, owner, hopCount: request.hopCount, key: request.key, purpose: request.purpose };
    if (request.origin.peerId === this.peerId) {
      this.handleSuccessorFound(answer);
    } else {
      this.context.send(request.origin.peerId, CHORD_MESSAGES.SUCCESSOR_FOUND, answer);
    }
  }

  handleSuccessorFound(answer) {
    const pending = this.pendingLookups.get(answer.lookupId);
    if (!pending) {
      return;
    }
    this.pendingLookups.delete(answer.lookupId);
    if (pending.purpose === LOOKUP_PURPOSES.JOIN) {
      this.successorList = [answer.owner];
      this.isJoined = true;
      this.context.onJoined(this);
      this.stabilize();
    } else if (pending.purpose === LOOKUP_PURPOSES.FINGER) {
      this.fingers[pending.fingerIndex].node = answer.owner;
    }
    this.context.onLookupCompleted(this, { ...answer, purpose: pending.purpose, latencySeconds: this.context.now() - pending.startedAt });
  }

  stabilize() {
    if (!this.isJoined) {
      return;
    }
    if (this.successor.peerId === this.peerId) {
      if (this.predecessor && this.predecessor.peerId !== this.peerId) {
        this.successorList = [this.predecessor];
      }
      return;
    }
    const successor = this.successor;
    this.context.send(successor.peerId, CHORD_MESSAGES.GET_PREDECESSOR, { asker: this.self }, {
      onFailure: () => this.forgetPeer(successor.peerId)
    });
  }

  handleGetPredecessor(request) {
    this.context.send(request.asker.peerId, CHORD_MESSAGES.PREDECESSOR_REPLY, {
      predecessor: this.predecessor,
      successorList: this.successorList
    });
  }

  handlePredecessorReply(fromPeer, reply) {
    let successor = this.successor;
    if (successor.peerId !== fromPeer.peerId) {
      return;
    }
    if (reply.predecessor && reply.predecessor.peerId !== this.peerId && isInOpenInterval(reply.predecessor.chordId, this.chordId, successor.chordId)) {
      successor = reply.predecessor;
    }
    const inherited = successor.peerId === fromPeer.peerId ? reply.successorList : [fromPeer, ...reply.successorList];
    this.successorList = [successor, ...inherited]
      .filter((peer, index, all) => peer.peerId !== this.peerId && all.findIndex((other) => other.peerId === peer.peerId) === index)
      .slice(0, SUCCESSOR_LIST_LENGTH);
    if (this.successorList.length === 0) {
      this.successorList = [this.self];
    }
    this.context.send(this.successor.peerId, CHORD_MESSAGES.NOTIFY, { candidate: this.self });
  }

  handleNotify(message) {
    const candidate = message.candidate;
    if (candidate.peerId === this.peerId) {
      return;
    }
    if (!this.predecessor || isInOpenInterval(candidate.chordId, this.predecessor.chordId, this.chordId)) {
      this.predecessor = candidate;
    }
    if (this.successor.peerId === this.peerId) {
      this.successorList = [candidate];
    }
  }

  fixFingers() {
    if (!this.isJoined) {
      return;
    }
    const fingerIndex = this.nextFingerToFix;
    this.nextFingerToFix = (this.nextFingerToFix + 1) % RING_BITS;
    this.startLookup(this.fingers[fingerIndex].start, LOOKUP_PURPOSES.FINGER, { fingerIndex });
  }

  checkPredecessor() {
    if (!this.isJoined || !this.predecessor || this.predecessor.peerId === this.peerId) {
      return;
    }
    const predecessor = this.predecessor;
    this.context.send(predecessor.peerId, CHORD_MESSAGES.PING, { asker: this.self }, {
      onFailure: () => {
        if (this.predecessor && this.predecessor.peerId === predecessor.peerId) {
          this.predecessor = null;
        }
      }
    });
  }

  handlePing(message) {
    this.context.send(message.asker.peerId, CHORD_MESSAGES.PONG, {});
  }

  handleLeave(message) {
    const leavingId = message.leaving.peerId;
    if (message.newSuccessorList && this.successor.peerId === leavingId) {
      const replacements = message.newSuccessorList.filter((peer) => peer.peerId !== this.peerId && peer.peerId !== leavingId);
      this.successorList = replacements.length > 0 ? replacements.slice(0, SUCCESSOR_LIST_LENGTH) : [this.self];
    }
    if (this.predecessor && this.predecessor.peerId === leavingId) {
      this.predecessor = message.newPredecessor && message.newPredecessor.peerId !== this.peerId ? message.newPredecessor : null;
    }
    this.forgetPeer(leavingId);
  }

  // A peer that did not answer (or left) is removed from every table; the next stabilization fills the gaps
  forgetPeer(peerId) {
    const remaining = this.successorList.filter((peer) => peer.peerId !== peerId);
    this.successorList = remaining.length > 0 ? remaining : [this.self];
    if (this.predecessor && this.predecessor.peerId === peerId) {
      this.predecessor = null;
    }
    for (const finger of this.fingers) {
      if (finger.node && finger.node.peerId === peerId) {
        finger.node = null;
      }
    }
  }

  handleMessage(type, fromPeer, payload) {
    switch (type) {
      case CHORD_MESSAGES.FIND_SUCCESSOR: this.handleFindSuccessor(payload); break;
      case CHORD_MESSAGES.SUCCESSOR_FOUND: this.handleSuccessorFound(payload); break;
      case CHORD_MESSAGES.GET_PREDECESSOR: this.handleGetPredecessor(payload); break;
      case CHORD_MESSAGES.PREDECESSOR_REPLY: this.handlePredecessorReply(fromPeer, payload); break;
      case CHORD_MESSAGES.NOTIFY: this.handleNotify(payload); break;
      case CHORD_MESSAGES.PING: this.handlePing(payload); break;
      case CHORD_MESSAGES.LEAVE: this.handleLeave(payload); break;
      default: break;
    }
  }

  describe() {
    return {
      peerId: this.peerId,
      chordId: this.chordId,
      isJoined: this.isJoined,
      predecessor: this.predecessor,
      successorList: this.successorList,
      fingers: this.fingers.map((finger) => ({ start: finger.start, node: finger.node }))
    };
  }
}
