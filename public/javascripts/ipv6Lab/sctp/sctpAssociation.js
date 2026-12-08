import {
  ASSOCIATION_STATES,
  ASSOCIATION_STATE_LABELS,
  SCTP_STREAMS,
  NGAP_MESSAGES_BY_STREAM,
  NGAP_RESPONSES,
  NGAP_PORT,
  GNB_EPHEMERAL_PORT,
  ADVERTISED_RECEIVER_WINDOW,
  INITIAL_RETRANSMISSION_TIMEOUT_TICKS,
  MAXIMUM_RETRANSMISSION_TIMEOUT_TICKS,
  MAXIMUM_CHUNKS_PER_PACKET
} from './sctpCatalog.js';
import { SctpSender } from './sctpSender.js';
import { SctpReceiver } from './sctpReceiver.js';
import { SctpPathManager } from './sctpPathManager.js';
import { measurePacketBytes, summarizeChunk } from './sctpChunkFields.js';
import { tr } from '../../i18n/language.js';

export const ENDPOINT_ROLES = { GNB: 'gnb', AMF: 'amf' };
const LOG_LIMIT = 60;
const EVENT_LIMIT = 30;
const UE_TRAFFIC_INTERVAL_TICKS = 2;
const MANAGEMENT_TRAFFIC_INTERVAL_TICKS = 12;
const STREAM_IDS = SCTP_STREAMS.map((stream) => stream.id);

function createEndpoint() {
  return {
    sender: new SctpSender(STREAM_IDS),
    receiver: new SctpReceiver(STREAM_IDS),
    ownTag: null,
    peerTag: null,
    needsSack: false,
    retransmissionTimeoutTicks: INITIAL_RETRANSMISSION_TIMEOUT_TICKS
  };
}

// Chunk-level SCTP association between a gNB and the AMF. Time advances in ticks; a packet sent in one tick
// arrives in the next, so a request and its answer take two ticks (one round trip)
export class SctpAssociation {
  constructor({ paths, random }) {
    this.random = random;
    this.tick = 0;
    this.state = ASSOCIATION_STATES.CLOSED;
    this.isServerAssociated = false;
    this.events = [];
    this.log = [];
    this.inFlight = [];
    this.sentThisTick = [];
    this.nextPacketId = 1;
    this.isAutoTrafficEnabled = true;
    this.shouldLoseNextDataPacket = false;
    this.controlTimerStartTick = null;
    this.pendingControlChunk = null;
    this.nextMessageIndexByStream = new Map(STREAM_IDS.map((streamId) => [streamId, 0]));
    this.pathManager = new SctpPathManager(paths, (text, kind) => this.addEvent(text, kind));
    this.gnb = createEndpoint();
    this.amf = createEndpoint();
  }

  addEvent(text, kind = 'info') {
    this.events.push({ tick: this.tick, text, kind });
    this.events = this.events.slice(-EVENT_LIMIT);
  }

  createTag() {
    return Math.floor(this.random.next() * 0xffffffff) || 1;
  }

  createInitialTsn() {
    return 1000 + Math.floor(this.random.next() * 50000);
  }

  updatePaths(paths) {
    this.pathManager.updatePaths(paths);
  }

  setAutoTraffic(isEnabled) {
    this.isAutoTrafficEnabled = isEnabled;
  }

  loseNextDataPacket() {
    this.shouldLoseNextDataPacket = true;
    this.addEvent(tr('El siguiente paquete con datos del gNB se perderá en la red.', 'The next gNB packet carrying data will be lost in the network.'), 'warning');
  }

  open() {
    if (this.state !== ASSOCIATION_STATES.CLOSED) {
      return;
    }
    this.gnb = createEndpoint();
    this.amf = createEndpoint();
    this.isServerAssociated = false;
    this.gnb.ownTag = this.createTag();
    this.gnb.sender.start(this.createInitialTsn());
    this.gnb.sender.enqueue(0, 'NG SETUP REQUEST');
    this.state = ASSOCIATION_STATES.COOKIE_WAIT;
    this.pendingControlChunk = this.buildInitChunk();
    this.controlTimerStartTick = this.tick;
    this.sendControl(ENDPOINT_ROLES.GNB, this.pendingControlChunk);
    this.addEvent(tr('El gNB envía INIT con su etiqueta de verificación y sus dos direcciones IPv6.', 'The gNB sends INIT with its verification tag and its two IPv6 addresses.'));
  }

  close() {
    if (this.state === ASSOCIATION_STATES.ESTABLISHED) {
      this.state = ASSOCIATION_STATES.SHUTDOWN_PENDING;
      this.addEvent(tr('Cierre ordenado: el gNB deja de aceptar mensajes nuevos y espera a que se confirmen los pendientes.', 'Graceful shutdown: the gNB stops accepting new messages and waits for the pending ones to be acknowledged.'));
    }
  }

  enqueueMessage(streamId) {
    if (this.state !== ASSOCIATION_STATES.ESTABLISHED) {
      this.addEvent(tr('Primero hay que abrir la asociación.', 'The association must be opened first.'), 'warning');
      return;
    }
    const messages = NGAP_MESSAGES_BY_STREAM[streamId];
    const messageIndex = this.nextMessageIndexByStream.get(streamId);
    this.nextMessageIndexByStream.set(streamId, messageIndex + 1);
    this.gnb.sender.enqueue(streamId, messages[messageIndex % messages.length]);
  }

  buildInitChunk() {
    return {
      type: 'INIT',
      initiateTag: this.gnb.ownTag,
      advertisedWindow: ADVERTISED_RECEIVER_WINDOW,
      outboundStreams: STREAM_IDS.length,
      inboundStreams: STREAM_IDS.length,
      initialTsn: this.gnb.sender.nextTsn,
      addresses: this.pathManager.paths.map((path) => path.localAddress)
    };
  }

  getEndpoint(role) {
    return role === ENDPOINT_ROLES.GNB ? this.gnb : this.amf;
  }

  // INIT travels with verification tag 0 because the peer's tag is still unknown
  send(role, pathIndex, chunks, { verificationTag } = {}) {
    const path = this.pathManager.paths[pathIndex];
    const endpoint = this.getEndpoint(role);
    const carriesData = chunks.some((chunk) => chunk.type === 'DATA');
    let lossCause = null;
    if (!path || !path.isUp) {
      lossCause = tr('camino cortado', 'path cut');
    } else if (role === ENDPOINT_ROLES.GNB && carriesData && this.shouldLoseNextDataPacket) {
      this.shouldLoseNextDataPacket = false;
      lossCause = tr('pérdida provocada', 'forced loss');
    }
    const isFromGnb = role === ENDPOINT_ROLES.GNB;
    const packet = {
      id: this.nextPacketId++,
      tick: this.tick,
      from: role,
      pathIndex,
      pathLabel: path ? path.label : '—',
      sourceAddress: path ? (isFromGnb ? path.localAddress : path.remoteAddress) : '—',
      destinationAddress: path ? (isFromGnb ? path.remoteAddress : path.localAddress) : '—',
      sourcePort: isFromGnb ? GNB_EPHEMERAL_PORT : NGAP_PORT,
      destinationPort: isFromGnb ? NGAP_PORT : GNB_EPHEMERAL_PORT,
      verificationTag: verificationTag ?? endpoint.peerTag ?? 0,
      chunks,
      lossCause
    };
    packet.bytes = measurePacketBytes(packet);
    if (!lossCause) {
      this.inFlight.push({ packet, arriveTick: this.tick + 1 });
    }
    this.sentThisTick.push(packet);
    this.log.push({
      tick: this.tick,
      packet,
      summary: chunks.map(summarizeChunk).join(' + ')
    });
    this.log = this.log.slice(-LOG_LIMIT);
    return packet;
  }

  sendControl(role, chunk, extraChunks = []) {
    const verificationTag = chunk.type === 'INIT' ? 0 : undefined;
    return this.send(role, this.pathManager.activeIndex, [chunk, ...extraChunks], { verificationTag });
  }

  step() {
    this.tick += 1;
    this.sentThisTick = [];
    const arriving = this.inFlight.filter((entry) => entry.arriveTick <= this.tick);
    this.inFlight = this.inFlight.filter((entry) => entry.arriveTick > this.tick);
    for (const { packet } of arriving) {
      if (packet.from === ENDPOINT_ROLES.GNB) {
        this.receiveAtAmf(packet);
      } else {
        this.receiveAtGnb(packet);
      }
    }
    this.runControlTimer();
    if (this.state === ASSOCIATION_STATES.ESTABLISHED || this.state === ASSOCIATION_STATES.SHUTDOWN_PENDING) {
      this.runRetransmissionTimer(ENDPOINT_ROLES.GNB);
      this.runHeartbeats();
      this.generateTraffic();
      this.sendData(ENDPOINT_ROLES.GNB);
      this.tryShutdown();
    }
    if (this.isServerAssociated) {
      this.runRetransmissionTimer(ENDPOINT_ROLES.AMF);
      this.sendData(ENDPOINT_ROLES.AMF);
    }
    return this.sentThisTick;
  }

  // The AMF keeps no state until COOKIE-ECHO: everything it needs travels inside the signed cookie
  receiveAtAmf(packet) {
    const replies = [];
    for (const chunk of packet.chunks) {
      switch (chunk.type) {
        case 'INIT': {
          const amfTag = this.createTag();
          const amfInitialTsn = this.createInitialTsn();
          replies.push({
            type: 'INIT_ACK',
            initiateTag: amfTag,
            advertisedWindow: ADVERTISED_RECEIVER_WINDOW,
            outboundStreams: STREAM_IDS.length,
            inboundStreams: STREAM_IDS.length,
            initialTsn: amfInitialTsn,
            addresses: this.pathManager.paths.map((path) => path.remoteAddress),
            cookie: { amfTag, amfInitialTsn, gnbTag: chunk.initiateTag, gnbInitialTsn: chunk.initialTsn, lengthBytes: 196 }
          });
          this.amf.peerTag = chunk.initiateTag;
          this.addEvent(tr('El AMF responde INIT-ACK con una cookie firmada y no guarda nada todavía (protege de inundaciones de INIT).', 'The AMF answers INIT-ACK with a signed cookie and stores nothing yet (protection against INIT floods).'));
          break;
        }
        case 'COOKIE_ECHO':
          if (!this.isServerAssociated) {
            this.isServerAssociated = true;
            this.amf.ownTag = chunk.cookie.amfTag;
            this.amf.peerTag = chunk.cookie.gnbTag;
            this.amf.sender.start(chunk.cookie.amfInitialTsn);
            this.amf.receiver.start(chunk.cookie.gnbInitialTsn);
            this.addEvent(tr('El AMF valida la cookie y crea la asociación.', 'The AMF validates the cookie and creates the association.'), 'success');
          }
          replies.push({ type: 'COOKIE_ACK' });
          break;
        case 'DATA': {
          const { isDuplicate } = this.amf.receiver.receiveData(chunk);
          this.amf.needsSack = true;
          const response = NGAP_RESPONSES[chunk.message];
          if (!isDuplicate && response) {
            this.amf.sender.enqueue(chunk.streamId, response);
          }
          break;
        }
        case 'SACK':
          this.applySack(ENDPOINT_ROLES.AMF, chunk, packet.pathIndex);
          break;
        case 'HEARTBEAT':
          replies.push({ type: 'HEARTBEAT_ACK', heartbeatInfo: chunk.heartbeatInfo });
          break;
        case 'SHUTDOWN':
          this.amf.sender.handleSack({ cumulativeTsnAck: chunk.cumulativeTsnAck, gapBlocks: [], duplicateTsns: [] });
          replies.push({ type: 'SHUTDOWN_ACK' });
          break;
        case 'SHUTDOWN_COMPLETE':
          this.isServerAssociated = false;
          break;
      }
    }
    if (replies.length > 0) {
      this.send(ENDPOINT_ROLES.AMF, packet.pathIndex, replies);
    }
  }

  receiveAtGnb(packet) {
    for (const chunk of packet.chunks) {
      switch (chunk.type) {
        case 'INIT_ACK':
          if (this.state === ASSOCIATION_STATES.COOKIE_WAIT) {
            this.gnb.peerTag = chunk.initiateTag;
            this.gnb.receiver.start(chunk.initialTsn);
            this.state = ASSOCIATION_STATES.COOKIE_ECHOED;
            this.gnb.retransmissionTimeoutTicks = INITIAL_RETRANSMISSION_TIMEOUT_TICKS;
            this.controlTimerStartTick = this.tick;
            this.pendingControlChunk = { type: 'COOKIE_ECHO', cookie: chunk.cookie };
            // DATA may already travel with COOKIE-ECHO: the first NGAP message gains one round trip
            const bundledData = this.gnb.sender.takeNewChunks(MAXIMUM_CHUNKS_PER_PACKET - 1, this.tick, this.pathManager.activeIndex);
            this.sendControl(ENDPOINT_ROLES.GNB, this.pendingControlChunk, bundledData);
            this.addEvent(tr('El gNB devuelve la cookie (COOKIE-ECHO) y ya incluye datos en el mismo paquete.', 'The gNB returns the cookie (COOKIE-ECHO) and already bundles data in the same packet.'));
          }
          break;
        case 'COOKIE_ACK':
          if (this.state === ASSOCIATION_STATES.COOKIE_ECHOED) {
            this.state = ASSOCIATION_STATES.ESTABLISHED;
            this.pendingControlChunk = null;
            this.controlTimerStartTick = null;
            this.addEvent(tr('Asociación ESTABLISHED.', 'Association ESTABLISHED.'), 'success');
          }
          break;
        case 'DATA':
          this.gnb.receiver.receiveData(chunk);
          this.gnb.needsSack = true;
          break;
        case 'SACK':
          this.applySack(ENDPOINT_ROLES.GNB, chunk, packet.pathIndex);
          break;
        case 'HEARTBEAT_ACK': {
          const path = this.pathManager.paths[chunk.heartbeatInfo.pathIndex];
          if (path) {
            path.heartbeatSentTick = null;
          }
          this.pathManager.recordAcknowledgement(chunk.heartbeatInfo.pathIndex);
          break;
        }
        case 'SHUTDOWN_ACK':
          this.send(ENDPOINT_ROLES.GNB, packet.pathIndex, [{ type: 'SHUTDOWN_COMPLETE' }]);
          this.state = ASSOCIATION_STATES.CLOSED;
          this.pendingControlChunk = null;
          this.controlTimerStartTick = null;
          this.addEvent(tr('Asociación cerrada sin perder ningún mensaje (SHUTDOWN-COMPLETE).', 'Association closed without losing any message (SHUTDOWN-COMPLETE).'), 'success');
          break;
      }
    }
  }

  applySack(role, sack, pathIndex) {
    const endpoint = this.getEndpoint(role);
    const { acknowledgedCount } = endpoint.sender.handleSack(sack);
    if (acknowledgedCount > 0) {
      endpoint.retransmissionTimeoutTicks = INITIAL_RETRANSMISSION_TIMEOUT_TICKS;
      this.pathManager.recordAcknowledgement(pathIndex);
    }
    if (role === ENDPOINT_ROLES.GNB && sack.gapBlocks.length > 0) {
      this.addEvent(tr(`SACK con huecos: el AMF tiene hasta el TSN ${sack.cumulativeTsnAck} seguido y bloques sueltos después.`, `SACK with gaps: the AMF has everything up to TSN ${sack.cumulativeTsnAck} in order and separate blocks after it.`), 'warning');
    }
  }

  // T1-init / T1-cookie / T2-shutdown: the handshake and shutdown chunks are repeated until answered
  runControlTimer() {
    if (!this.pendingControlChunk || this.controlTimerStartTick === null) {
      return;
    }
    if (this.tick - this.controlTimerStartTick < this.gnb.retransmissionTimeoutTicks) {
      return;
    }
    this.pathManager.recordTimeout(this.pathManager.activeIndex, tr(`${this.pendingControlChunk.type.replace('_', '-')} sin respuesta`, `${this.pendingControlChunk.type.replace('_', '-')} unanswered`));
    this.gnb.retransmissionTimeoutTicks = Math.min(MAXIMUM_RETRANSMISSION_TIMEOUT_TICKS, this.gnb.retransmissionTimeoutTicks * 2);
    this.controlTimerStartTick = this.tick;
    const chunk = this.pendingControlChunk.type === 'INIT' ? this.buildInitChunk() : this.pendingControlChunk;
    this.sendControl(ENDPOINT_ROLES.GNB, chunk);
  }

  // T3-rtx: unacknowledged data is resent, preferably to another address, and the timeout doubles
  runRetransmissionTimer(role) {
    const endpoint = this.getEndpoint(role);
    const oldest = endpoint.sender.findOldestOutstanding();
    if (!oldest || this.tick - oldest.lastSentTick < endpoint.retransmissionTimeoutTicks) {
      return;
    }
    this.pathManager.recordTimeout(oldest.pathIndex, tr('T3-rtx expira', 'T3-rtx expires'));
    endpoint.retransmissionTimeoutTicks = Math.min(MAXIMUM_RETRANSMISSION_TIMEOUT_TICKS, endpoint.retransmissionTimeoutTicks * 2);
    const alternativeIndex = this.pathManager.findAlternativeIndex();
    const pathIndex = alternativeIndex >= 0 ? alternativeIndex : this.pathManager.activeIndex;
    const chunks = endpoint.sender.takeTimeoutRetransmissions(this.tick, pathIndex);
    if (role === ENDPOINT_ROLES.GNB) {
      this.addEvent(tr(`Retransmisión por temporizador de ${chunks.map((chunk) => `TSN ${chunk.tsn}`).join(', ')} por el camino ${this.pathManager.paths[pathIndex].label}.`, `Timer retransmission of ${chunks.map((chunk) => `TSN ${chunk.tsn}`).join(', ')} over path ${this.pathManager.paths[pathIndex].label}.`), 'warning');
    }
    this.send(role, pathIndex, chunks);
  }

  runHeartbeats() {
    for (const pathIndex of this.pathManager.findHeartbeatsDue(this.tick)) {
      const path = this.pathManager.paths[pathIndex];
      if (path.heartbeatSentTick !== null) {
        this.pathManager.recordTimeout(pathIndex, tr('HEARTBEAT sin respuesta', 'HEARTBEAT unanswered'));
      }
      path.lastHeartbeatTick = this.tick;
      path.heartbeatSentTick = this.tick;
      this.send(ENDPOINT_ROLES.GNB, pathIndex, [{ type: 'HEARTBEAT', heartbeatInfo: { pathIndex, address: path.remoteAddress, sentTick: this.tick } }]);
    }
  }

  generateTraffic() {
    if (!this.isAutoTrafficEnabled || this.state !== ASSOCIATION_STATES.ESTABLISHED) {
      return;
    }
    if (this.tick % UE_TRAFFIC_INTERVAL_TICKS === 0) {
      this.enqueueMessage(this.tick % (UE_TRAFFIC_INTERVAL_TICKS * 2) === 0 ? 1 : 2);
    }
    if (this.tick % MANAGEMENT_TRAFFIC_INTERVAL_TICKS === 0) {
      this.enqueueMessage(0);
    }
  }

  // Bundling: SACK first, then fast retransmissions, then new DATA, all in one packet when they fit
  sendData(role) {
    const endpoint = this.getEndpoint(role);
    const pathIndex = this.pathManager.activeIndex;
    const chunks = [];
    if (endpoint.needsSack) {
      chunks.push({ type: 'SACK', advertisedWindow: ADVERTISED_RECEIVER_WINDOW, ...endpoint.receiver.buildSack() });
      endpoint.needsSack = false;
    }
    const fastRetransmissions = endpoint.sender.takeFastRetransmissions(this.tick, pathIndex);
    if (fastRetransmissions.length > 0 && role === ENDPOINT_ROLES.GNB) {
      this.addEvent(tr(`Retransmisión rápida de ${fastRetransmissions.map((chunk) => `TSN ${chunk.tsn}`).join(', ')}: tres SACK seguidos lo daban por perdido.`, `Fast retransmission of ${fastRetransmissions.map((chunk) => `TSN ${chunk.tsn}`).join(', ')}: three SACKs in a row reported it missing.`), 'warning');
    }
    chunks.push(...fastRetransmissions);
    if (this.state !== ASSOCIATION_STATES.SHUTDOWN_SENT) {
      chunks.push(...endpoint.sender.takeNewChunks(MAXIMUM_CHUNKS_PER_PACKET - fastRetransmissions.length, this.tick, pathIndex));
    }
    if (chunks.length > 0) {
      this.send(role, pathIndex, chunks);
    }
  }

  tryShutdown() {
    if (this.state !== ASSOCIATION_STATES.SHUTDOWN_PENDING || this.gnb.sender.hasOutstandingData() || this.gnb.sender.hasQueuedData()) {
      return;
    }
    this.state = ASSOCIATION_STATES.SHUTDOWN_SENT;
    this.pendingControlChunk = { type: 'SHUTDOWN', cumulativeTsnAck: this.gnb.receiver.cumulativeTsnAck };
    this.controlTimerStartTick = this.tick;
    this.sendControl(ENDPOINT_ROLES.GNB, this.pendingControlChunk);
    this.addEvent(tr('Todo confirmado: el gNB envía SHUTDOWN.', 'Everything acknowledged: the gNB sends SHUTDOWN.'));
  }

  getSnapshot() {
    return {
      tick: this.tick,
      state: this.state,
      stateLabel: ASSOCIATION_STATE_LABELS[this.state],
      isServerAssociated: this.isServerAssociated,
      isAutoTrafficEnabled: this.isAutoTrafficEnabled,
      isLossArmed: this.shouldLoseNextDataPacket,
      tags: { gnb: this.gnb.ownTag, amf: this.amf.ownTag },
      retransmissionTimeoutTicks: this.gnb.retransmissionTimeoutTicks,
      paths: this.pathManager.getSnapshot(),
      gnbSender: this.gnb.sender.getSnapshot(),
      amfStreams: this.amf.receiver.getSnapshot(),
      gnbStreams: this.gnb.receiver.getSnapshot(),
      log: [...this.log],
      events: [...this.events]
    };
  }
}
