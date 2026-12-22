import { SeededRandom } from '../../shared/seededRandom.js';
import { Scheduler } from './scheduler.js';
import { PeerNetwork } from './peerNetwork.js';
import { ChurnController } from './churnController.js';
import { DepartureWatcher } from './departureWatcher.js';
import { computeKeyChordId, RING_SIZE } from '../chord/chordIdentifiers.js';
import { measureRingHealth } from '../chord/ringInspector.js';

const MAXIMUM_EVENT_LOG = 60;

// Parses what the user types in the lookup box: a number 0..255 is a position, anything else is hashed
export function resolveLookupKey(keyText) {
  const trimmed = String(keyText).trim();
  if (/^\d+$/.test(trimmed) && Number(trimmed) < RING_SIZE) {
    return { key: Number(trimmed), keyLabel: `#${trimmed}` };
  }
  return { key: computeKeyChordId(trimmed), keyLabel: trimmed };
}

// Whole simulation of one level: IPv6 underlay, Chord overlay and, from level 3, the blockchain on top
export class BlockchainEngine {
  constructor({ topologyDefinition, settings, extensions = [] }) {
    this.settings = settings;
    this.random = new SeededRandom(settings.seed);
    this.scheduler = new Scheduler();
    this.peerNetwork = new PeerNetwork({ topologyDefinition, scheduler: this.scheduler, random: this.random, settings });
    this.events = [];
    this.churn = new ChurnController({
      scheduler: this.scheduler,
      random: this.random,
      peerNetwork: this.peerNetwork,
      onChurn: ({ kind, peerId }) => this.recordEvent(kind, { peerId })
    });
    this.departures = new DepartureWatcher({
      scheduler: this.scheduler,
      peerNetwork: this.peerNetwork,
      onNoticed: ({ askerPeerId, silentPeerId, seconds }) => this.recordEvent('silence', { peerId: askerPeerId, lostPeerId: silentPeerId, seconds }),
      onForgotten: ({ peerId, isFailure, seconds }) => this.recordEvent('forgotten', { peerId, isFailure, seconds })
    });
    this.peerNetwork.onDeparture = (peerId, isFailure) => this.departures.watch(peerId, isFailure);
    this.peerNetwork.onSilence = (askerPeerId, silentPeerId) => this.departures.noteSilence(askerPeerId, silentPeerId);
    if (settings.latencyScale) {
      this.peerNetwork.transport.setLatencyScale(settings.latencyScale);
    }
    this.peerNetwork.onLookupFinished = (trace) => this.recordEvent('lookup-done', {
      peerId: trace.originPeerId, key: trace.key, keyLabel: trace.keyLabel, ownerPeerId: trace.ownerPeerId, hopCount: trace.hopCount, isCorrect: trace.ownerPeerId === trace.idealOwnerPeerId
    });
    this.extensions = extensions.map((createExtension) => createExtension(this));
    this.peerNetwork.startIdealRing(settings.initialPeerIds);
    if (settings.churn) {
      this.churn.configure(settings.churn);
    }
  }

  get paymentFollower() {
    return this.extensions.find((extension) => extension.paymentFollower)?.paymentFollower ?? null;
  }

  now() {
    return this.scheduler.now();
  }

  recordEvent(kind, details) {
    this.eventCount = (this.eventCount || 0) + 1;
    this.events.push({ eventId: this.eventCount, time: this.now(), kind, ...details });
    if (this.events.length > MAXIMUM_EVENT_LOG) {
      this.events.shift();
    }
  }

  advanceTo(targetTime) {
    this.scheduler.advanceTo(targetTime, (fromTime, toTime) => {
      for (const extension of this.extensions) {
        extension.beforeEvent?.(fromTime, toTime);
      }
    });
  }

  joinPeer(peerId) {
    if (this.peerNetwork.join(peerId)) this.recordEvent('join', { peerId });
  }

  leavePeer(peerId) {
    if (this.peerNetwork.leave(peerId)) this.recordEvent('leave', { peerId });
  }

  failPeer(peerId) {
    if (this.peerNetwork.fail(peerId)) this.recordEvent('fail', { peerId });
  }

  lookupKey(fromPeerId, keyText) {
    const { key, keyLabel } = resolveLookupKey(keyText);
    const lookupId = this.peerNetwork.startUserLookup(fromPeerId, key, keyLabel);
    if (lookupId) {
      this.recordEvent('lookup', { peerId: fromPeerId, key, keyLabel });
    }
    return lookupId;
  }

  configureChurn(churnSettings) {
    this.churn.configure(churnSettings);
  }

  handleCommand(command) {
    switch (command.action) {
      case 'join': this.joinPeer(command.peerId); break;
      case 'leave': this.leavePeer(command.peerId); break;
      case 'fail': this.failPeer(command.peerId); break;
      case 'lookup': this.lookupKey(command.peerId, command.keyText); break;
      case 'churn': this.configureChurn(command.churn); break;
      case 'set-latency-scale': this.peerNetwork.transport.setLatencyScale(command.latencyScale); break;
      default:
        for (const extension of this.extensions) {
          extension.handleCommand?.(command);
        }
    }
  }

  drainTransmissions() {
    return this.peerNetwork.drainTransmissions();
  }

  findMessage(messageId) {
    return this.peerNetwork.log.find(messageId);
  }

  inspect(kind, identifier) {
    for (const extension of this.extensions) {
      const result = extension.inspect?.(kind, identifier);
      if (result !== undefined) return result;
    }
    return null;
  }

  buildSnapshot() {
    const network = this.peerNetwork;
    const chordNodes = [...network.chordNodes.values()];
    const onlineNodes = chordNodes.filter((node) => network.isOnline(node.peerId));
    const snapshot = {
      time: this.now(),
      peers: network.terminals.map((terminal) => {
        const node = network.chordNodes.get(terminal.id);
        const isOnline = network.isOnline(terminal.id);
        return {
          peerId: terminal.id,
          hostId: terminal.hostId || null,
          address: terminal.address,
          prefix: terminal.prefix,
          chordId: network.chordIdOf(terminal),
          isOnline,
          isCrashed: !network.isTerminalUp(terminal.id),
          state: isOnline && node ? node.describe() : null
        };
      }),
      ringHealth: measureRingHealth(onlineNodes),
      lookups: network.lookupTraces.slice(),
      counters: network.counters,
      quicConnections: network.quic.count(),
      latencyScale: network.transport.latencyScale,
      messages: network.log.recent(120).map(({ payload, ...entry }) => entry),
      events: this.events.slice()
    };
    for (const extension of this.extensions) {
      extension.extendSnapshot?.(snapshot);
    }
    return snapshot;
  }
}
