import { ChordNode, CHORD_MESSAGES, LOOKUP_PURPOSES, MAINTENANCE_PERIODS, SUCCESSOR_LIST_LENGTH } from '../chord/chordNode.js';
import { computePeerChordId, P2P_PORT } from '../chord/chordIdentifiers.js';
import { buildIdealRing, computeIdealState, idealOwnerOfKey } from '../chord/ringInspector.js';
import { IpTransport } from '../network/ipTransport.js';
import { HostAwareTransport } from '../network/hostAwareTransport.js';
import { QuicSessions } from '../network/quicSessions.js';
import { categorizeMessage, payloadBytes, LOSS_CAUSES, MESSAGE_TYPES, TRANSPORT_OVERHEAD_BYTES, LONG_HEADER_OVERHEAD_BYTES } from '../network/messageCatalog.js';
import { MessageLog } from './messageLog.js';

const MINIMUM_FAILURE_DETECTION_SECONDS = 0.3;
const PROBE_TIMEOUT_RTT_FACTOR = 3;
const MAXIMUM_PENDING_TRANSMISSIONS = 400;
const MAXIMUM_LOOKUP_TRACES = 12;

function itemCountOf(type, payload) {
  if (type === CHORD_MESSAGES.PREDECESSOR_REPLY) return payload.successorList.length;
  if (type === CHORD_MESSAGES.LEAVE) return (payload.newSuccessorList || []).length;
  return payload?.itemCount || 0;
}

// Full identifiers of the transaction or block a message is about; the visible fields only carry them shortened
function subjectOf(payload) {
  const txid = payload?.transaction?.txid ?? payload?.txid;
  const blockHash = payload?.block?.hash ?? payload?.hash;
  return txid || blockHash ? { txid, blockHash } : null;
}

// Peers of RedP2PAcademica on the terminals, and how their messages cross the IPv6 network over QUIC
export class PeerNetwork {
  constructor({ topologyDefinition, scheduler, random, settings }) {
    this.topologyDefinition = topologyDefinition;
    this.scheduler = scheduler;
    this.random = random;
    this.settings = settings;
    this.transport = new HostAwareTransport(new IpTransport(topologyDefinition), (peerId) => this.hostOf(peerId));
    this.quic = new QuicSessions();
    this.log = new MessageLog();
    this.terminals = topologyDefinition.nodes.filter((node) => node.type === 'terminal');
    this.chordNodes = new Map();
    this.onlinePeerIds = new Set();
    this.crashedPeerIds = new Set();
    this.generationByPeer = new Map();
    this.handshakeReadyAt = new Map();
    this.pendingTransmissions = [];
    this.lookupTraces = [];
    this.nextLookupNumber = 1;
    this.messageHandlers = new Map();
    this.membershipListeners = [];
    this.counters = { messagesByCategory: {}, bytesByCategory: {}, lookupsCompleted: 0, lookupHopsTotal: 0 };
  }

  registerHandler(type, handler) {
    this.messageHandlers.set(type, handler);
  }

  onMembershipChange(listener) {
    this.membershipListeners.push(listener);
  }

  terminalOf(peerId) {
    return this.terminals.find((terminal) => terminal.id === peerId);
  }

  hostOf(peerId) {
    return this.terminalOf(peerId)?.hostId || peerId;
  }

  // An extra peer that runs on an existing terminal with another IPv6 address of the same /64
  addVirtualPeer({ id, hostId, address, prefix }) {
    if (!this.terminalOf(id)) {
      this.terminals.push({ id, type: 'terminal', label: id, hostId, address, prefix, isVirtual: true });
    }
  }

  // Two peers cannot share an identifier: the second one is refused when it tries to join
  isChordIdTaken(chordId, exceptPeerId) {
    return [...this.onlinePeerIds].some((peerId) => peerId !== exceptPeerId && this.chordNodes.get(peerId)?.chordId === chordId);
  }

  chordIdOf(terminal) {
    return computePeerChordId(terminal.address, P2P_PORT, { prefix: terminal.prefix, prefixOnly: this.settings.idFromPrefixOnly });
  }

  isOnline(peerId) {
    return this.onlinePeerIds.has(peerId);
  }

  // A peer that fails is a terminal that is switched off: unlike one that leaves the ring, it does nothing at all
  isTerminalUp(peerId) {
    return !this.crashedPeerIds.has(peerId);
  }

  // A terminal without the P2P application can still use BLKacademica as a light client over HTTP/3
  isEndpointUp(peerId, type, role) {
    if (!this.isTerminalUp(peerId)) return false;
    return MESSAGE_TYPES[type]?.lightClientEnd === role || this.isOnline(peerId);
  }

  joinedNodes() {
    return [...this.onlinePeerIds].map((peerId) => this.chordNodes.get(peerId)).filter((node) => node && node.isJoined);
  }

  createNode(terminal) {
    const node = new ChordNode({ peerId: terminal.id, chordId: this.chordIdOf(terminal), context: this.createContext(terminal.id) });
    this.chordNodes.set(terminal.id, node);
    this.generationByPeer.set(terminal.id, (this.generationByPeer.get(terminal.id) || 0) + 1);
    this.onlinePeerIds.add(terminal.id);
    this.crashedPeerIds.delete(terminal.id);
    return node;
  }

  // Levels start with a ring that has already converged, so that the lesson begins from a correct state
  startIdealRing(peerIds) {
    const nodes = peerIds.map((peerId) => this.createNode(this.terminalOf(peerId)));
    const idealRing = buildIdealRing(nodes);
    for (const node of nodes) {
      node.adoptIdealState(computeIdealState(node, idealRing, SUCCESSOR_LIST_LENGTH));
      this.startMaintenance(node);
    }
    this.notifyMembership();
  }

  join(peerId) {
    if (this.isOnline(peerId) || this.isChordIdTaken(this.chordIdOf(this.terminalOf(peerId)), peerId)) {
      return false;
    }
    const bootstrapCandidates = this.joinedNodes();
    const node = this.createNode(this.terminalOf(peerId));
    if (bootstrapCandidates.length === 0) {
      node.createRing();
    } else {
      const bootstrap = bootstrapCandidates.slice().sort((first, second) => first.peerId.localeCompare(second.peerId, 'en', { numeric: true }))[0];
      node.join(bootstrap.self);
    }
    this.startMaintenance(node);
    this.notifyMembership();
    return true;
  }

  leave(peerId) {
    const node = this.chordNodes.get(peerId);
    if (!node || !this.isOnline(peerId)) {
      return false;
    }
    node.leave();
    this.goOffline(peerId);
    this.onDeparture?.(peerId, false);
    return true;
  }

  fail(peerId) {
    if (!this.isOnline(peerId)) {
      return false;
    }
    this.crashedPeerIds.add(peerId);
    this.goOffline(peerId);
    this.onDeparture?.(peerId, true);
    return true;
  }

  goOffline(peerId) {
    this.onlinePeerIds.delete(peerId);
    this.quic.closeAllOf(peerId);
    this.generationByPeer.set(peerId, (this.generationByPeer.get(peerId) || 0) + 1);
    this.notifyMembership();
  }

  notifyMembership() {
    for (const listener of this.membershipListeners) {
      listener();
    }
  }

  startMaintenance(node) {
    const generation = this.generationByPeer.get(node.peerId);
    const scale = this.settings.maintenancePeriodScale || 1;
    const repeat = (periodSeconds, task) => {
      const run = () => {
        if (this.generationByPeer.get(node.peerId) !== generation || !this.isOnline(node.peerId)) {
          return;
        }
        task();
        this.scheduler.schedule(periodSeconds * scale * this.random.uniform(0.8, 1.2), run);
      };
      this.scheduler.schedule(periodSeconds * scale * this.random.uniform(0.2, 1), run);
    };
    repeat(MAINTENANCE_PERIODS.stabilize, () => node.stabilize());
    repeat(MAINTENANCE_PERIODS.fixFingers, () => node.fixFingers());
    repeat(MAINTENANCE_PERIODS.checkPredecessor, () => node.checkPredecessor());
  }

  createContext(peerId) {
    return {
      now: () => this.scheduler.now(),
      nextLookupId: () => `L${this.nextLookupNumber++}`,
      send: (toPeerId, type, payload, options = {}) => this.send(peerId, toPeerId, type, payload, options),
      onJoined: () => this.notifyMembership(),
      onLookupCompleted: (node, answer) => this.completeLookupTrace(node, answer)
    };
  }

  startUserLookup(fromPeerId, key, keyLabel) {
    const node = this.chordNodes.get(fromPeerId);
    if (!node || !this.isOnline(fromPeerId) || !node.isJoined) {
      return null;
    }
    const lookupId = `L${this.nextLookupNumber++}`;
    this.lookupTraces.push({
      lookupId,
      key,
      keyLabel,
      originPeerId: fromPeerId,
      startedAt: this.scheduler.now(),
      overlayHops: [{ peerId: fromPeerId, chordId: node.chordId }],
      ipHops: [],
      ownerPeerId: null,
      completedAt: null
    });
    if (this.lookupTraces.length > MAXIMUM_LOOKUP_TRACES) {
      this.lookupTraces.shift();
    }
    node.startLookup(key, LOOKUP_PURPOSES.USER, { lookupId });
    return lookupId;
  }

  traceFor(lookupId) {
    return this.lookupTraces.find((trace) => trace.lookupId === lookupId);
  }

  completeLookupTrace(node, answer) {
    this.counters.lookupsCompleted += 1;
    this.counters.lookupHopsTotal += answer.hopCount;
    const trace = this.traceFor(answer.lookupId);
    if (trace) {
      trace.ownerPeerId = answer.owner.peerId;
      trace.completedAt = this.scheduler.now();
      trace.hopCount = answer.hopCount;
      trace.idealOwnerPeerId = idealOwnerOfKey(this.joinedNodes(), trace.key)?.peerId ?? null;
      this.onLookupFinished?.(trace);
    }
  }

  // Sends one overlay message; a first contact opens the QUIC connection (1 RTT) before the data goes out
  send(fromPeerId, toPeerId, type, payload, { onFailure = null, extraBytes = 0, summary = null } = {}) {
    if (!this.isEndpointUp(fromPeerId, type, 'from')) {
      return;
    }
    const now = this.scheduler.now();
    const category = categorizeMessage(type, payload);
    const bytes = payloadBytes(type, itemCountOf(type, payload)) + extraBytes + TRANSPORT_OVERHEAD_BYTES;
    let sendAt = now;
    if (!this.quic.isEstablished(fromPeerId, toPeerId)) {
      sendAt = this.openConnection(fromPeerId, toPeerId, type);
      if (sendAt === null) {
        this.scheduleFailure(fromPeerId, toPeerId, onFailure, type);
        return;
      }
    }
    const delivery = this.transport.describeDelivery(fromPeerId, toPeerId, bytes);
    const isDestinationOnline = this.isEndpointUp(toPeerId, type, 'to');
    const isDestinationLightClient = MESSAGE_TYPES[type].lightClientEnd === 'to';
    const entry = this.log.add({
      time: sendAt,
      fromPeerId,
      toPeerId,
      type,
      category,
      bytes,
      payload: summary || payload,
      subject: subjectOf(payload),
      nodePath: delivery.nodePath,
      hopDelaysMs: delivery.hopDelaysMs,
      routerHops: delivery.routerHops,
      lost: !isDestinationOnline,
      lossCause: isDestinationOnline ? null : this.lossCauseOf(toPeerId)
    });
    this.countMessage(category, bytes);
    this.recordOverlayHop(type, payload, fromPeerId, toPeerId, delivery);
    this.queueTransmission(entry, sendAt - now);
    const generation = this.generationByPeer.get(toPeerId);
    this.scheduler.scheduleAt(sendAt + delivery.delaySeconds, () => {
      if (!this.isEndpointUp(toPeerId, type, 'to') || (!isDestinationLightClient && this.generationByPeer.get(toPeerId) !== generation)) {
        this.scheduleFailure(fromPeerId, toPeerId, onFailure, type);
        return;
      }
      this.deliver(fromPeerId, toPeerId, type, payload, entry);
    });
  }

  // Returns when data can be sent, or null if the other side never answers (it will be detected by the timeout)
  openConnection(fromPeerId, toPeerId, type) {
    const isDestinationUp = () => this.isEndpointUp(toPeerId, type, 'to');
    const pairKey = this.quic.pairKey(fromPeerId, toPeerId);
    const now = this.scheduler.now();
    const readyAt = this.handshakeReadyAt.get(pairKey);
    if (readyAt !== undefined && readyAt > now) {
      return readyAt;
    }
    const initialBytes = 1200 + LONG_HEADER_OVERHEAD_BYTES;
    const outward = this.transport.describeDelivery(fromPeerId, toPeerId, initialBytes);
    const initialEntry = this.log.add({
      time: now, fromPeerId, toPeerId, type: 'QUIC_INITIAL', category: 'transport', bytes: initialBytes,
      payload: {}, nodePath: outward.nodePath, hopDelaysMs: outward.hopDelaysMs, routerHops: outward.routerHops, lost: !isDestinationUp(),
      lossCause: isDestinationUp() ? null : this.lossCauseOf(toPeerId)
    });
    this.countMessage('transport', initialBytes);
    this.queueTransmission(initialEntry, 0);
    if (!isDestinationUp()) {
      return null;
    }
    const back = this.transport.describeDelivery(toPeerId, fromPeerId, initialBytes);
    const handshakeEntry = this.log.add({
      time: now + outward.delaySeconds, fromPeerId: toPeerId, toPeerId: fromPeerId, type: 'QUIC_HANDSHAKE', category: 'transport',
      bytes: initialBytes, payload: {}, nodePath: back.nodePath, hopDelaysMs: back.hopDelaysMs, routerHops: back.routerHops, lost: false
    });
    this.countMessage('transport', initialBytes);
    this.queueTransmission(handshakeEntry, outward.delaySeconds);
    const establishedAt = now + outward.delaySeconds + back.delaySeconds;
    this.handshakeReadyAt.set(pairKey, establishedAt);
    this.scheduler.scheduleAt(establishedAt, () => {
      if (this.isEndpointUp(fromPeerId, type, 'from') && isDestinationUp()) {
        this.quic.establish(fromPeerId, toPeerId);
      }
      this.handshakeReadyAt.delete(pairKey);
    });
    return establishedAt;
  }

  lossCauseOf(peerId) {
    return this.isTerminalUp(peerId) ? LOSS_CAUSES.LEFT : LOSS_CAUSES.CRASHED;
  }

  // QUIC only notices a dead peer when its probe timeouts expire (a few RTTs without acknowledgement)
  scheduleFailure(fromPeerId, toPeerId, onFailure, type) {
    if (!onFailure) {
      return;
    }
    const roundTrip = this.transport.roundTripSeconds(fromPeerId, toPeerId);
    const generation = this.generationByPeer.get(fromPeerId);
    this.scheduler.schedule(Math.max(MINIMUM_FAILURE_DETECTION_SECONDS, PROBE_TIMEOUT_RTT_FACTOR * roundTrip), () => {
      if (this.isEndpointUp(fromPeerId, type, 'from') && this.generationByPeer.get(fromPeerId) === generation) {
        this.onSilence?.(fromPeerId, toPeerId);
        onFailure();
      }
    });
  }

  deliver(fromPeerId, toPeerId, type, payload, entry) {
    const fromNode = this.chordNodes.get(fromPeerId);
    const fromReference = { peerId: fromPeerId, chordId: fromNode ? fromNode.chordId : null };
    if (CHORD_MESSAGES[type]) {
      this.chordNodes.get(toPeerId).handleMessage(type, fromReference, payload);
      return;
    }
    const handler = this.messageHandlers.get(type);
    if (handler) {
      handler({ fromPeerId, toPeerId, payload, entry });
    }
  }

  recordOverlayHop(type, payload, fromPeerId, toPeerId, delivery) {
    if (type !== CHORD_MESSAGES.FIND_SUCCESSOR && type !== CHORD_MESSAGES.SUCCESSOR_FOUND) {
      return;
    }
    const trace = this.traceFor(payload.lookupId);
    if (!trace) {
      return;
    }
    trace.ipHops.push({ fromPeerId, toPeerId, routerHops: delivery.routerHops, delaySeconds: delivery.delaySeconds, isReply: type === CHORD_MESSAGES.SUCCESSOR_FOUND });
    if (type === CHORD_MESSAGES.FIND_SUCCESSOR) {
      trace.overlayHops.push({ peerId: toPeerId, chordId: this.chordNodes.get(toPeerId)?.chordId ?? null });
    }
  }

  countMessage(category, bytes) {
    this.counters.messagesByCategory[category] = (this.counters.messagesByCategory[category] || 0) + 1;
    this.counters.bytesByCategory[category] = (this.counters.bytesByCategory[category] || 0) + bytes;
  }

  queueTransmission(entry, startDelaySeconds) {
    if (this.pendingTransmissions.length >= MAXIMUM_PENDING_TRANSMISSIONS || entry.nodePath.length < 2) {
      return;
    }
    // Nobody answers at the address of a switched-off terminal, so its router drops the packet: it never arrives
    const reachedHops = entry.lossCause === LOSS_CAUSES.CRASHED ? entry.nodePath.length - 1 : entry.nodePath.length;
    this.pendingTransmissions.push({
      messageId: entry.messageId,
      type: entry.type,
      category: entry.category,
      subject: entry.subject,
      fromPeerId: entry.fromPeerId,
      toPeerId: entry.toPeerId,
      bytes: entry.bytes,
      nodePath: entry.nodePath.slice(0, reachedHops),
      hopDelaysMs: entry.hopDelaysMs.slice(0, reachedHops - 1),
      dropped: entry.lost,
      lossCause: entry.lossCause ?? null,
      startDelaySeconds
    });
  }

  drainTransmissions() {
    const transmissions = this.pendingTransmissions;
    this.pendingTransmissions = [];
    return transmissions;
  }
}
