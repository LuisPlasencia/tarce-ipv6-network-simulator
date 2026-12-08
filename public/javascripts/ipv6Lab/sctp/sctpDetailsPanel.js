import { ASSOCIATION_STATE_ORDER, ASSOCIATION_STATE_LABELS, SCTP_STREAMS, PATH_MAXIMUM_RETRANSMISSIONS } from './sctpCatalog.js';
import { describePacketHeaders } from './sctpChunkFields.js';
import { renderHeaderLayers } from '../ui/headerLayerView.js';
import { tr } from '../../i18n/language.js';

const PATH_STATUS_LABELS = { active: tr('activo (lleva los datos)', 'active (carries the data)'), standby: tr('de reserva (HEARTBEAT)', 'standby (HEARTBEAT)'), inactive: tr('inactivo', 'inactive') };
const VISIBLE_LOG_ENTRIES = 25;

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

// Analyser of the association: state machine, paths, per-stream delivery, unacknowledged data and chunk log
export class SctpDetailsPanel {
  constructor({ statesContainer, pathsContainer, streamsContainer, outstandingContainer, logList, packetDetailContainer, eventsList }) {
    this.statesContainer = statesContainer;
    this.pathsContainer = pathsContainer;
    this.streamsContainer = streamsContainer;
    this.outstandingContainer = outstandingContainer;
    this.logList = logList;
    this.packetDetailContainer = packetDetailContainer;
    this.eventsList = eventsList;
    this.selectedPacketId = null;
    this.latestSnapshot = null;
  }

  update(snapshot) {
    this.latestSnapshot = snapshot;
    this.renderStates(snapshot);
    this.renderPaths(snapshot);
    this.renderStreams(snapshot);
    this.renderOutstanding(snapshot);
    this.renderLog(snapshot);
    this.renderEvents(snapshot);
    this.renderPacketDetail();
  }

  selectPacket(packetId) {
    this.selectedPacketId = packetId;
    if (this.latestSnapshot) {
      this.renderLog(this.latestSnapshot);
    }
    this.renderPacketDetail();
  }

  renderStates(snapshot) {
    const list = createElement('ol', 'sctp-states');
    for (const state of ASSOCIATION_STATE_ORDER) {
      const item = createElement('li', state === snapshot.state ? 'is-current' : '', ASSOCIATION_STATE_LABELS[state]);
      list.appendChild(item);
    }
    const note = createElement(
      'p',
      'panel-hint',
      tr(`AMF: ${snapshot.isServerAssociated ? 'asociación creada' : 'sin estado guardado'} · etiquetas gNB ${snapshot.tags.gnb ? `0x${snapshot.tags.gnb.toString(16)}` : '—'}, AMF ${snapshot.tags.amf ? `0x${snapshot.tags.amf.toString(16)}` : '—'}`, `AMF: ${snapshot.isServerAssociated ? 'association created' : 'no stored state'} · tags gNB ${snapshot.tags.gnb ? `0x${snapshot.tags.gnb.toString(16)}` : '—'}, AMF ${snapshot.tags.amf ? `0x${snapshot.tags.amf.toString(16)}` : '—'}`)
    );
    this.statesContainer.replaceChildren(list, note);
  }

  renderPaths(snapshot) {
    this.pathsContainer.replaceChildren(
      ...snapshot.paths.map((path) => {
        const card = createElement('div', `path-card${path.isActive ? ' is-active' : ''}${path.status === 'inactive' ? ' is-down' : ''}`);
        card.append(
          createElement('strong', '', tr(`Camino ${path.label}${path.isPrimary ? ' (primario)' : ''}`, `Path ${path.label}${path.isPrimary ? ' (primary)' : ''}`)),
          createElement('span', '', `${path.localAddress} ↔ ${path.remoteAddress}`),
          createElement('span', '', tr(`Estado: ${PATH_STATUS_LABELS[path.status]}${path.isNetworkUp ? '' : ' · enlace cortado'}`, `State: ${PATH_STATUS_LABELS[path.status]}${path.isNetworkUp ? '' : ' · link cut'}`)),
          createElement('span', '', tr(`Errores: ${path.errorCount} (límite ${PATH_MAXIMUM_RETRANSMISSIONS})${path.lastHeartbeatTick !== null ? ` · último HEARTBEAT en el tick ${path.lastHeartbeatTick}` : ''}`, `Errors: ${path.errorCount} (limit ${PATH_MAXIMUM_RETRANSMISSIONS})${path.lastHeartbeatTick !== null ? ` · last HEARTBEAT at tick ${path.lastHeartbeatTick}` : ''}`))
        );
        return card;
      })
    );
  }

  renderStreams(snapshot) {
    this.streamsContainer.replaceChildren(
      ...snapshot.amfStreams.map((streamState) => {
        const stream = SCTP_STREAMS.find((candidate) => candidate.id === streamState.streamId);
        const card = createElement('div', 'sctp-stream');
        card.style.setProperty('--stream-color', stream.color);
        card.appendChild(createElement('strong', '', stream.label));
        card.appendChild(createElement('span', 'panel-hint', tr(`Siguiente SSN esperado: ${streamState.nextSsn}`, `Next expected SSN: ${streamState.nextSsn}`)));
        const delivered = createElement('ul', 'sctp-message-list');
        delivered.append(
          ...[...streamState.delivered].reverse().map((entry) => createElement('li', 'is-delivered', `SSN ${entry.ssn} · ${entry.message}`))
        );
        const held = streamState.held.map((entry) => createElement('li', 'is-held', tr(`SSN ${entry.ssn} · ${entry.message} (retenido: falta el SSN ${streamState.nextSsn})`, `SSN ${entry.ssn} · ${entry.message} (held: SSN ${streamState.nextSsn} is missing)`)));
        delivered.prepend(...held);
        card.appendChild(delivered);
        return card;
      })
    );
  }

  renderOutstanding(snapshot) {
    const outstanding = snapshot.gnbSender.outstanding;
    const text =
      outstanding.length === 0
        ? tr('El gNB no tiene datos sin confirmar.', 'The gNB has no unacknowledged data.')
        : outstanding
            .map((entry) => tr(`TSN ${entry.tsn} (S${entry.streamId}, ${entry.message})${entry.retransmissions ? ` · ${entry.retransmissions} retransmisión(es)` : ''}${entry.missIndications ? ` · ${entry.missIndications} SACK sin él` : ''}`, `TSN ${entry.tsn} (S${entry.streamId}, ${entry.message})${entry.retransmissions ? ` · ${entry.retransmissions} retransmission(s)` : ''}${entry.missIndications ? ` · ${entry.missIndications} SACK without it` : ''}`))
            .join(' · ');
    this.outstandingContainer.textContent = tr(`${text} · Mensajes en cola: ${snapshot.gnbSender.queuedMessages}.`, `${text} · Queued messages: ${snapshot.gnbSender.queuedMessages}.`);
  }

  renderLog(snapshot) {
    const entries = [...snapshot.log].reverse().slice(0, VISIBLE_LOG_ENTRIES);
    this.logList.replaceChildren(
      ...entries.map((entry) => {
        const item = createElement('li');
        const button = createElement(
          'button',
          `sctp-log-entry${entry.packet.lossCause ? ' is-lost' : ''}`,
          tr(`t${entry.tick} · ${entry.packet.from === 'gnb' ? 'gNB → AMF' : 'AMF → gNB'} · ${entry.packet.pathLabel} · ${entry.summary}${entry.packet.lossCause ? ` · PERDIDO (${entry.packet.lossCause})` : ''}`, `t${entry.tick} · ${entry.packet.from === 'gnb' ? 'gNB → AMF' : 'AMF → gNB'} · ${entry.packet.pathLabel} · ${entry.summary}${entry.packet.lossCause ? ` · LOST (${entry.packet.lossCause})` : ''}`)
        );
        button.type = 'button';
        button.setAttribute('aria-pressed', String(entry.packet.id === this.selectedPacketId));
        button.addEventListener('click', () => this.selectPacket(entry.packet.id));
        item.appendChild(button);
        return item;
      })
    );
  }

  renderEvents(snapshot) {
    this.eventsList.replaceChildren(
      ...[...snapshot.events].reverse().map((event) => createElement('li', `event-${event.kind}`, `t${event.tick} · ${event.text}`))
    );
  }

  renderPacketDetail() {
    const entry = this.latestSnapshot ? this.latestSnapshot.log.find((logEntry) => logEntry.packet.id === this.selectedPacketId) : null;
    if (!entry) {
      this.packetDetailContainer.replaceChildren(createElement('p', 'panel-hint', tr('Pulsa un paquete del registro (o del grafo) para ver sus campos.', 'Tap a packet in the log (or in the graph) to see its fields.')));
      return;
    }
    this.packetDetailContainer.replaceChildren(
      createElement('p', 'processing-title', tr(`Paquete del tick ${entry.tick} · ${entry.packet.bytes} B`, `Packet from tick ${entry.tick} · ${entry.packet.bytes} B`)),
      ...renderHeaderLayers(describePacketHeaders(entry.packet))
    );
  }
}
