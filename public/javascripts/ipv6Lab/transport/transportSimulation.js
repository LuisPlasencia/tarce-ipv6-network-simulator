import { SeededRandom } from '../../shared/seededRandom.js';
import { TRANSPORT_PROTOCOLS, TRANSPORT_STREAMS, SEGMENT_STATUSES, PATH_RECOVERY } from './transportProtocols.js';
import { tr } from '../../i18n/language.js';

const INITIAL_CONGESTION_WINDOW = 4;
const INITIAL_SLOW_START_THRESHOLD = 24;
const MAXIMUM_CONGESTION_WINDOW = 48;
const SCTP_PATH_MAXIMUM_RETRANSMISSIONS = 3;
// QUIC declares the path broken after two probe timeouts and validates the new one before migrating
const QUIC_PROBE_TIMEOUTS_BEFORE_MIGRATION = 2;
const ROUTING_CONVERGENCE_ROUNDS = 4;
const HEARTBEAT_INTERVAL_ROUNDS = 2;
const HISTORY_ROUNDS = 40;
const EVENT_LIMIT = 14;

function createPathState(path) {
  return { ...path, congestionWindow: INITIAL_CONGESTION_WINDOW, slowStartThreshold: INITIAL_SLOW_START_THRESHOLD, consecutiveTimeouts: 0 };
}

// Round-based model (one round = one RTT of the active path) of one transport protocol carrying three streams
class TransportConnection {
  constructor(protocolId, paths, seed) {
    this.protocolId = protocolId;
    this.protocol = TRANSPORT_PROTOCOLS[protocolId];
    this.random = new SeededRandom(seed);
    this.paths = paths.map(createPathState);
    this.activePathIndex = 0;
    this.reportedDownPathIndexes = new Set();
    this.roundsOnBrokenPath = 0;
    this.isRerouted = false;
    this.round = 0;
    this.elapsedMs = 0;
    this.backlogByStream = TRANSPORT_STREAMS.map(() => 0);
    this.retransmissionsByStream = TRANSPORT_STREAMS.map(() => 0);
    this.history = [];
    this.windowHistory = [];
    this.events = [];
    this.statsByStream = TRANSPORT_STREAMS.map(() => ({ delivered: 0, lost: 0, delayed: 0, delayRoundsTotal: 0 }));
  }

  get isReliable() {
    return this.protocol.isReliable;
  }

  // SCTP and QUIC choose their own path; TCP and UDP use whatever IP routing gives them
  get choosesOwnPath() {
    return this.protocol.pathRecovery !== PATH_RECOVERY.ROUTING;
  }

  addEvent(text) {
    this.events.push({ round: this.round, text });
    if (this.events.length > EVENT_LIMIT) {
      this.events.shift();
    }
  }

  getActivePath() {
    return this.paths[this.activePathIndex];
  }

  // TCP and UDP follow whatever path IP routing gives them: after a failure they wait for the IGP to reconverge
  getEffectivePathForSingleHomed() {
    const primary = this.paths[0];
    if (primary.isUp) {
      return primary;
    }
    return this.isRerouted && this.paths[1] && this.paths[1].isUp ? this.paths[1] : null;
  }

  handleOutage(path) {
    this.roundsOnBrokenPath += 1;
    if (this.protocol.pathRecovery === PATH_RECOVERY.MIGRATION) {
      this.handleQuicOutage(path);
      return;
    }
    if (this.protocol.pathRecovery === PATH_RECOVERY.MULTIHOMING) {
      path.consecutiveTimeouts += 1;
      path.slowStartThreshold = Math.max(2, Math.floor(path.congestionWindow / 2));
      path.congestionWindow = 1;
      if (path.consecutiveTimeouts <= SCTP_PATH_MAXIMUM_RETRANSMISSIONS) {
        this.addEvent(tr(`Retransmisión ${path.consecutiveTimeouts}/${SCTP_PATH_MAXIMUM_RETRANSMISSIONS} sin respuesta en el camino ${path.label}.`, `Retransmission ${path.consecutiveTimeouts}/${SCTP_PATH_MAXIMUM_RETRANSMISSIONS} unanswered on path ${path.label}.`));
      }
      const alternativeIndex = this.paths.findIndex((candidate, index) => index !== this.activePathIndex && candidate.isUp);
      if (path.consecutiveTimeouts >= SCTP_PATH_MAXIMUM_RETRANSMISSIONS && alternativeIndex >= 0) {
        this.activePathIndex = alternativeIndex;
        this.addEvent(tr(`Failover: la asociación pasa al camino ${this.paths[alternativeIndex].label} sin cerrar la sesión.`, `Failover: the association moves to path ${this.paths[alternativeIndex].label} without closing the session.`));
      } else if (path.consecutiveTimeouts === SCTP_PATH_MAXIMUM_RETRANSMISSIONS) {
        this.addEvent(tr('No hay otro camino disponible: el multihoming no puede ayudar y la asociación queda a la espera de que vuelva el enlace.', 'There is no other path available: multihoming cannot help and the association waits for the link to come back.'));
      }
      return;
    }
    if (this.isReliable) {
      path.slowStartThreshold = Math.max(2, Math.floor(path.congestionWindow / 2));
      path.congestionWindow = 1;
    }
    if (!this.isRerouted && this.roundsOnBrokenPath >= ROUTING_CONVERGENCE_ROUNDS && this.paths[1] && this.paths[1].isUp) {
      this.isRerouted = true;
      this.addEvent(tr(`El IGP reconverge tras ${ROUTING_CONVERGENCE_ROUNDS} RTT: ${this.protocolId.toUpperCase()} sigue por otra ruta${this.isReliable ? ' empezando de nuevo con ventana 1' : ''}.`, `The IGP reconverges after ${ROUTING_CONVERGENCE_ROUNDS} RTT: ${this.protocolId.toUpperCase()} carries on over another route${this.isReliable ? ' starting again with a window of 1' : ''}.`));
    }
  }

  // Connection migration (RFC 9000 section 9): the client probes the new path and keeps the same connection
  handleQuicOutage(path) {
    path.consecutiveTimeouts += 1;
    path.slowStartThreshold = Math.max(2, Math.floor(path.congestionWindow / 2));
    path.congestionWindow = 1;
    if (path.consecutiveTimeouts <= QUIC_PROBE_TIMEOUTS_BEFORE_MIGRATION) {
      this.addEvent(tr(`PTO ${path.consecutiveTimeouts}/${QUIC_PROBE_TIMEOUTS_BEFORE_MIGRATION}: sin acuse en el camino ${path.label}.`, `PTO ${path.consecutiveTimeouts}/${QUIC_PROBE_TIMEOUTS_BEFORE_MIGRATION}: no acknowledgement on path ${path.label}.`));
    }
    if (path.consecutiveTimeouts !== QUIC_PROBE_TIMEOUTS_BEFORE_MIGRATION) {
      return;
    }
    const alternativeIndex = this.paths.findIndex((candidate, index) => index !== this.activePathIndex && candidate.isUp);
    if (alternativeIndex < 0) {
      this.addEvent(tr('No hay otro camino que validar: la conexión espera, sin perder su estado.', 'There is no other path to validate: the connection waits, without losing its state.'));
      return;
    }
    const newPath = this.paths[alternativeIndex];
    this.activePathIndex = alternativeIndex;
    newPath.congestionWindow = INITIAL_CONGESTION_WINDOW;
    newPath.slowStartThreshold = INITIAL_SLOW_START_THRESHOLD;
    this.addEvent(tr(`PATH_CHALLENGE / PATH_RESPONSE por el camino ${newPath.label}: la conexión migra con el mismo Connection ID y la ventana reiniciada.`, `PATH_CHALLENGE / PATH_RESPONSE over path ${newPath.label}: the connection migrates with the same Connection ID and a reset window.`));
  }

  // Splits the sending budget among streams in round-robin order
  scheduleSegments(budget) {
    const queuedByStream = TRANSPORT_STREAMS.map((stream) => this.backlogByStream[stream.id] + stream.messagesPerRound);
    const segments = [];
    let remainingBudget = budget;
    while (remainingBudget > 0 && queuedByStream.some((count) => count > 0)) {
      for (const stream of TRANSPORT_STREAMS) {
        if (remainingBudget > 0 && queuedByStream[stream.id] > 0) {
          segments.push({ streamId: stream.id, isRetransmission: this.retransmissionsByStream[stream.id] > 0 });
          if (this.retransmissionsByStream[stream.id] > 0) {
            this.retransmissionsByStream[stream.id] -= 1;
          }
          queuedByStream[stream.id] -= 1;
          remainingBudget -= 1;
        }
      }
    }
    this.backlogByStream = queuedByStream;
    return segments;
  }

  step(manualLossStreamId) {
    this.round += 1;
    const path = this.choosesOwnPath ? this.getActivePath() : this.getEffectivePathForSingleHomed() || this.paths[0];
    const isPathWorking = this.choosesOwnPath ? path.isUp : Boolean(this.getEffectivePathForSingleHomed());
    this.elapsedMs += path.roundTripMs;
    const budget = this.isReliable ? Math.max(1, Math.floor(path.congestionWindow)) : Infinity;
    const segments = this.scheduleSegments(budget === Infinity ? 1000 : budget);
    let manualLossPending = manualLossStreamId !== null && manualLossStreamId !== undefined;
    const lostStreamIds = new Set();
    let anyLoss = false;

    for (const segment of segments) {
      const isManualLoss = manualLossPending && segment.streamId === manualLossStreamId;
      if (isManualLoss) {
        manualLossPending = false;
      }
      const isLost = !isPathWorking || isManualLoss || this.random.chance(path.lossProbability);
      if (isLost) {
        segment.status = SEGMENT_STATUSES.LOST;
        anyLoss = true;
        lostStreamIds.add(segment.streamId);
        if (this.isReliable) {
          this.backlogByStream[segment.streamId] += 1;
          this.retransmissionsByStream[segment.streamId] += 1;
        } else {
          this.statsByStream[segment.streamId].lost += 1;
        }
        continue;
      }
      // Head-of-line blocking: TCP holds every later byte behind a loss; SCTP and QUIC only the same stream
      const isBlocked = this.isReliable && (this.protocol.hasIndependentStreams ? lostStreamIds.has(segment.streamId) : lostStreamIds.size > 0);
      segment.status = isBlocked ? SEGMENT_STATUSES.BLOCKED : segment.isRetransmission ? SEGMENT_STATUSES.RETRANSMITTED : SEGMENT_STATUSES.DELIVERED;
      const stats = this.statsByStream[segment.streamId];
      stats.delivered += 1;
      const delayRounds = 1 + (isBlocked || segment.isRetransmission ? 1 : 0);
      stats.delayRoundsTotal += delayRounds;
      if (delayRounds > 1) {
        stats.delayed += 1;
      }
    }

    if (!isPathWorking) {
      this.handleOutage(path);
    } else {
      this.roundsOnBrokenPath = 0;
      path.consecutiveTimeouts = 0;
      if (this.isReliable) {
        if (anyLoss) {
          path.slowStartThreshold = Math.max(2, Math.floor(path.congestionWindow / 2));
          path.congestionWindow = path.slowStartThreshold;
        } else if (path.congestionWindow < path.slowStartThreshold) {
          path.congestionWindow = Math.min(path.slowStartThreshold, path.congestionWindow * 2);
        } else {
          path.congestionWindow = Math.min(MAXIMUM_CONGESTION_WINDOW, path.congestionWindow + 1);
        }
      }
    }
    if (this.protocol.pathRecovery === PATH_RECOVERY.MULTIHOMING && this.round % HEARTBEAT_INTERVAL_ROUNDS === 0) {
      const standbyPathIndex = this.paths.findIndex((candidate, index) => index !== this.activePathIndex);
      const standbyPath = this.paths[standbyPathIndex];
      if (standbyPath && !standbyPath.isUp && !this.reportedDownPathIndexes.has(standbyPathIndex)) {
        this.reportedDownPathIndexes.add(standbyPathIndex);
        this.addEvent(tr(`HEARTBEAT sin respuesta en el camino ${standbyPath.label}: se marca como inactivo.`, `HEARTBEAT unanswered on path ${standbyPath.label}: it is marked inactive.`));
      }
    }

    this.history.push({ round: this.round, activePathLabel: path.label, segments });
    this.history = this.history.slice(-HISTORY_ROUNDS);
    this.windowHistory.push({ round: this.round, windows: this.paths.map((candidate) => (this.isReliable ? candidate.congestionWindow : null)) });
    this.windowHistory = this.windowHistory.slice(-HISTORY_ROUNDS);
  }

  setPathUp(pathIndex, isUp) {
    const path = this.paths[pathIndex];
    if (!path || path.isUp === isUp) {
      return;
    }
    path.isUp = isUp;
    if (isUp) {
      path.consecutiveTimeouts = 0;
      this.reportedDownPathIndexes.delete(pathIndex);
      if (pathIndex === 0) {
        this.isRerouted = false;
        this.roundsOnBrokenPath = 0;
        // QUIC stays on the path it migrated to: nothing tells the client to go back
        if (this.protocol.pathRecovery === PATH_RECOVERY.MULTIHOMING && this.activePathIndex !== 0) {
          this.activePathIndex = 0;
          this.addEvent(tr('El HEARTBEAT vuelve a responder: la asociación regresa al camino principal.', 'The HEARTBEAT answers again: the association returns to the primary path.'));
        }
      }
    }
  }

  updatePathMetrics(paths) {
    paths.forEach((path, pathIndex) => {
      if (this.paths[pathIndex]) {
        this.paths[pathIndex].roundTripMs = path.roundTripMs;
        this.paths[pathIndex].lossProbability = path.lossProbability;
      }
    });
  }

  getSummary() {
    return {
      protocolId: this.protocolId,
      round: this.round,
      elapsedMs: this.elapsedMs,
      activePathLabel: this.choosesOwnPath ? this.getActivePath().label : (this.getEffectivePathForSingleHomed() || { label: tr('sin ruta', 'no route') }).label,
      paths: this.paths.map((path) => ({ label: path.label, isUp: path.isUp, congestionWindow: path.congestionWindow, roundTripMs: path.roundTripMs, lossProbability: path.lossProbability })),
      statsByStream: this.statsByStream.map((stats) => ({
        ...stats,
        averageDelayRounds: stats.delivered > 0 ? stats.delayRoundsTotal / stats.delivered : null
      })),
      history: this.history,
      windowHistory: this.windowHistory,
      events: this.events
    };
  }
}

// Runs SCTP, TCP, QUIC and UDP side by side with the same paths, losses injected at the same rounds and the same seed
export class TransportComparison {
  constructor({ paths, seed }) {
    this.connections = Object.fromEntries(Object.keys(TRANSPORT_PROTOCOLS).map((protocolId) => [protocolId, new TransportConnection(protocolId, paths, seed)]));
    this.pendingManualLossStreamId = null;
  }

  injectLoss(streamId) {
    this.pendingManualLossStreamId = streamId;
  }

  setPathUp(pathIndex, isUp) {
    for (const connection of Object.values(this.connections)) {
      connection.setPathUp(pathIndex, isUp);
    }
  }

  updatePathMetrics(paths) {
    for (const connection of Object.values(this.connections)) {
      connection.updatePathMetrics(paths);
    }
  }

  step() {
    for (const connection of Object.values(this.connections)) {
      connection.step(this.pendingManualLossStreamId);
    }
    this.pendingManualLossStreamId = null;
  }

  getSummaries() {
    return Object.fromEntries(Object.entries(this.connections).map(([protocolId, connection]) => [protocolId, connection.getSummary()]));
  }
}
