import { TRANSPORT_PROTOCOLS, TRANSPORT_STREAMS, SEGMENT_STATUSES, PATH_RECOVERY } from './transportProtocols.js';
import { TransportComparison } from './transportSimulation.js';
import { computeMultihomedPaths, applyNetworkConditions } from './transportPaths.js';
import { renderSignalingLadder } from '../ui/signalingLadder.js';
import { tr } from '../../i18n/language.js';

const ChartLibrary = globalThis.Chart;
const ROUND_INTERVAL_MS = 700;
const VISIBLE_ROUNDS = 14;
const SEED = 11;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const STATUS_COLORS = {
  [SEGMENT_STATUSES.DELIVERED]: '#2E9E5B',
  [SEGMENT_STATUSES.RETRANSMITTED]: '#2F5BEA',
  [SEGMENT_STATUSES.BLOCKED]: '#C98A12',
  [SEGMENT_STATUSES.LOST]: '#C62828'
};
const STATUS_LABELS = {
  [SEGMENT_STATUSES.DELIVERED]: tr('entregado', 'delivered'),
  [SEGMENT_STATUSES.RETRANSMITTED]: tr('retransmitido', 'retransmitted'),
  [SEGMENT_STATUSES.BLOCKED]: tr('retenido por HOL', 'held by HOL'),
  [SEGMENT_STATUSES.LOST]: tr('perdido', 'lost')
};
const PROTOCOL_COLORS = { sctp: '#F08A5D', tcp: '#1B2A3A', quic: '#2A9D8F', udp: '#B5651D' };
const WINDOW_NOTES = {
  [PATH_RECOVERY.MULTIHOMING]: tr('SCTP mantiene una ventana por camino: el secundario conserva la suya y el failover no empieza de cero.', 'SCTP keeps one window per path: the secondary keeps its own and failover does not start from zero.'),
  [PATH_RECOVERY.MIGRATION]: tr('QUIC reinicia la ventana al migrar (RFC 9000, 9.4): el camino nuevo puede tener otra capacidad.', 'QUIC resets the window when migrating (RFC 9000, 9.4): the new path may have a different capacity.'),
  [PATH_RECOVERY.ROUTING]: tr('Arranque lento, crecimiento lineal y reducción a la mitad con cada pérdida (diente de sierra).', 'Slow start, linear growth and halving on every loss (sawtooth).')
};

function createSvgElement(tagName, attributes, textContent) {
  const element = document.createElementNS(SVG_NAMESPACE, tagName);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  if (textContent !== undefined) {
    element.textContent = textContent;
  }
  return element;
}

function formatMs(value) {
  return value === null || value === undefined ? '—' : tr(`${value.toFixed(1).replace('.', ',')} ms`, `${value.toFixed(1)} ms`);
}

// SCTP vs TCP vs QUIC vs UDP over two real paths of the lab network: handshake, streams and HOL, congestion window, failover
export class TransportLabPanel {
  constructor({ elements, onLinkStateChange }) {
    this.elements = elements;
    this.onLinkStateChange = onLinkStateChange;
    this.selectedProtocolId = 'sctp';
    this.definition = null;
    this.failedLinkIds = new Set();
    this.latestLinkSnapshots = null;
    this.paths = [];
    this.comparison = null;
    this.timerId = null;
    this.isActive = false;

    for (const [protocolId, protocol] of Object.entries(TRANSPORT_PROTOCOLS)) {
      const label = document.createElement('label');
      label.className = 'segmented-option';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'transport-protocol';
      input.value = protocolId;
      input.checked = protocolId === this.selectedProtocolId;
      input.addEventListener('change', () => {
        this.selectedProtocolId = protocolId;
        this.render();
      });
      label.append(input, protocol.label);
      elements.protocolContainer.appendChild(label);
    }
    for (const stream of TRANSPORT_STREAMS) {
      elements.lossStreamSelect.appendChild(new Option(stream.label, String(stream.id), false, stream.id === 1));
    }
    elements.startButton.addEventListener('click', () => this.restart());
    elements.sourceSelect.addEventListener('change', () => this.restart());
    elements.destinationSelect.addEventListener('change', () => this.restart());
    elements.lossButton.addEventListener('click', () => {
      if (this.comparison) {
        this.comparison.injectLoss(Number(elements.lossStreamSelect.value));
      }
    });
    elements.cutButton.addEventListener('click', () => this.togglePrimaryPath());

    this.windowChart = new ChartLibrary(elements.windowChartCanvas, {
      type: 'line',
      data: { labels: [], datasets: [] },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { title: { display: true, text: tr('Ronda (RTT)', 'Round (RTT)') } },
          y: { title: { display: true, text: tr('Ventana (segmentos)', 'Window (segments)') }, beginAtZero: true }
        },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } }
      }
    });
  }

  setDefinition(definition) {
    this.definition = definition;
    const accessNodes = definition.nodes.filter((node) => node.type === 'access');
    const dataNetworks = definition.nodes.filter((node) => node.type === 'server');
    const previousSource = this.elements.sourceSelect.value;
    const previousDestination = this.elements.destinationSelect.value;
    this.elements.sourceSelect.replaceChildren(...accessNodes.map((node) => new Option(node.label, node.id, false, node.id === previousSource)));
    this.elements.destinationSelect.replaceChildren(...dataNetworks.map((node) => new Option(node.label, node.id, false, node.id === previousDestination)));
    this.restart();
  }

  setFailedLinks(failedLinkIds) {
    this.failedLinkIds = new Set(failedLinkIds);
    this.paths.forEach((path, pathIndex) => {
      const isUp = !path.linkIds.some((linkId) => this.failedLinkIds.has(linkId));
      path.isUp = isUp;
      if (this.comparison) {
        this.comparison.setPathUp(pathIndex, isUp);
      }
    });
    this.renderCutButton();
  }

  updateNetwork(linkSnapshots) {
    this.latestLinkSnapshots = linkSnapshots;
    if (this.comparison && this.paths.length > 0) {
      this.comparison.updatePathMetrics(applyNetworkConditions(this.paths, linkSnapshots));
    }
  }

  setActive(isActive) {
    this.isActive = isActive;
    if (isActive && !this.timerId) {
      this.timerId = setInterval(() => this.advanceRound(), ROUND_INTERVAL_MS);
    } else if (!isActive && this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  restart() {
    if (!this.definition || !this.elements.sourceSelect.value || !this.elements.destinationSelect.value) {
      return;
    }
    this.paths = computeMultihomedPaths(this.definition, this.elements.sourceSelect.value, this.elements.destinationSelect.value, this.failedLinkIds);
    this.comparison = this.paths.length > 0 ? new TransportComparison({ paths: applyNetworkConditions(this.paths, this.latestLinkSnapshots), seed: SEED }) : null;
    this.renderCutButton();
    this.render();
  }

  advanceRound() {
    if (this.comparison) {
      this.comparison.step();
      this.render();
    }
  }

  // Cuts the first link of the primary path that is not the access link, in the whole lab network
  togglePrimaryPath() {
    const primaryPath = this.paths[0];
    if (!primaryPath) {
      return;
    }
    const cuttableLinkId = primaryPath.linkIds.find((linkId, linkIndex) => linkIndex > 0) || primaryPath.linkIds[0];
    const isCurrentlyFailed = primaryPath.linkIds.some((linkId) => this.failedLinkIds.has(linkId));
    const linkToChange = isCurrentlyFailed ? primaryPath.linkIds.find((linkId) => this.failedLinkIds.has(linkId)) : cuttableLinkId;
    this.onLinkStateChange(linkToChange, isCurrentlyFailed);
  }

  renderCutButton() {
    const primaryPath = this.paths[0];
    const isFailed = Boolean(primaryPath) && primaryPath.linkIds.some((linkId) => this.failedLinkIds.has(linkId));
    this.elements.cutButton.textContent = isFailed ? tr('Restaurar camino principal', 'Restore primary path') : tr('Cortar camino principal', 'Cut primary path');
    this.elements.cutButton.disabled = !primaryPath;
  }

  render() {
    const protocol = TRANSPORT_PROTOCOLS[this.selectedProtocolId];
    this.elements.propertiesList.replaceChildren(
      ...protocol.properties.map((property) => {
        const item = document.createElement('li');
        item.textContent = property;
        return item;
      })
    );
    this.renderHandshake(protocol);
    if (!this.comparison) {
      this.elements.pathsContainer.textContent = tr('No hay ruta entre los extremos elegidos.', 'There is no route between the chosen endpoints.');
      return;
    }
    const summaries = this.comparison.getSummaries();
    const summary = summaries[this.selectedProtocolId];
    this.renderPaths(summary);
    this.renderLanes(summary);
    this.renderWindowChart(summary);
    this.renderComparison(summaries);
    this.elements.eventsList.replaceChildren(
      ...[...summary.events].reverse().map((event) => {
        const item = document.createElement('li');
        item.textContent = tr(`Ronda ${event.round}: ${event.text}`, `Round ${event.round}: ${event.text}`);
        return item;
      })
    );
  }

  renderHandshake(protocol) {
    const messages = protocol.handshake.length
      ? protocol.handshake.map((step) => ({ fromRole: step.from, toRole: step.from === 'client' ? 'server' : 'client', message: step.message, detail: step.detail }))
      : [{ fromRole: 'client', toRole: 'server', message: tr('Datagrama con datos (sin negociación previa)', 'Datagram with data (no prior handshake)'), detail: '' }];
    const sourceLabel = this.elements.sourceSelect.selectedOptions[0] ? this.elements.sourceSelect.selectedOptions[0].textContent : tr('Extremo A', 'Endpoint A');
    const destinationLabel = this.elements.destinationSelect.selectedOptions[0] ? this.elements.destinationSelect.selectedOptions[0].textContent : tr('Extremo B', 'Endpoint B');
    renderSignalingLadder(this.elements.handshakeContainer, {
      lanes: { client: sourceLabel, server: destinationLabel },
      messages,
      describeMessage: (message) => message.message,
      colorOf: () => PROTOCOL_COLORS[this.selectedProtocolId],
      width: 420
    });
    this.elements.handshakeNotes.replaceChildren(
      ...messages.filter((message) => message.detail).map((message) => {
        const item = document.createElement('li');
        item.textContent = `${message.message}: ${message.detail}`;
        return item;
      })
    );
  }

  renderPaths(summary) {
    this.elements.pathsContainer.replaceChildren(
      ...this.paths.map((path, pathIndex) => {
        const pathSummary = summary.paths[pathIndex];
        const card = document.createElement('div');
        const isActive = summary.activePathLabel === path.label;
        card.className = `path-card ${pathSummary.isUp ? '' : 'is-down'} ${isActive ? 'is-active' : ''}`;
        const usesPath = TRANSPORT_PROTOCOLS[this.selectedProtocolId].pathRecovery !== PATH_RECOVERY.ROUTING || pathIndex === 0 || isActive;
        card.innerHTML = '<strong></strong><span></span><small></small>';
        card.querySelector('strong').textContent = tr(`Camino ${path.label}${isActive ? ' · activo' : ''}${pathSummary.isUp ? '' : ' · caído'}`, `Path ${path.label}${isActive ? ' · active' : ''}${pathSummary.isUp ? '' : ' · down'}`);
        card.querySelector('span').textContent = path.nodeIds.join(' → ');
        card.querySelector('small').textContent = usesPath
          ? tr(`RTT ${formatMs(pathSummary.roundTripMs)} · pérdidas ${(pathSummary.lossProbability * 100).toFixed(2).replace('.', ',')} %`, `RTT ${formatMs(pathSummary.roundTripMs)} · loss ${(pathSummary.lossProbability * 100).toFixed(2)} %`)
          : tr('Sin uso: este protocolo solo tiene el camino que le dé el encaminamiento IP.', 'Unused: this protocol only has the path IP routing gives it.');
        return card;
      })
    );
  }

  renderLanes(summary) {
    const rounds = summary.history.slice(-VISIBLE_ROUNDS);
    const labelWidth = 92;
    const columnWidth = 46;
    const rowHeight = 34;
    const width = labelWidth + VISIBLE_ROUNDS * columnWidth;
    const lanesHeight = TRANSPORT_STREAMS.length * rowHeight + 22;
    const svg = createSvgElement('svg', { viewBox: `0 0 ${width} ${lanesHeight + 18}`, class: 'stream-lanes', role: 'img', 'aria-label': tr('Segmentos por flujo y ronda', 'Segments per flow and round') });
    Object.entries(STATUS_LABELS).forEach(([status, label], statusIndex) => {
      const legendX = labelWidth + statusIndex * 140;
      svg.appendChild(createSvgElement('rect', { x: legendX, y: lanesHeight + 4, width: 8, height: 8, rx: 1, fill: STATUS_COLORS[status] }));
      svg.appendChild(createSvgElement('text', { x: legendX + 12, y: lanesHeight + 12, class: 'lane-round' }, label));
    });
    TRANSPORT_STREAMS.forEach((stream, streamIndex) => {
      const y = 18 + streamIndex * rowHeight;
      svg.appendChild(createSvgElement('text', { x: 0, y: y + 14, class: 'lane-label', fill: stream.color }, stream.label));
      svg.appendChild(createSvgElement('line', { x1: labelWidth, y1: y + rowHeight - 4, x2: width, y2: y + rowHeight - 4, class: 'lane-separator' }));
    });
    rounds.forEach((roundEntry, roundIndex) => {
      const x = labelWidth + roundIndex * columnWidth;
      svg.appendChild(createSvgElement('text', { x: x + columnWidth / 2 - 4, y: 10, class: 'lane-round', 'text-anchor': 'middle' }, String(roundEntry.round)));
      TRANSPORT_STREAMS.forEach((stream, streamIndex) => {
        const streamSegments = roundEntry.segments.filter((segment) => segment.streamId === stream.id);
        streamSegments.slice(0, 12).forEach((segment, segmentIndex) => {
          svg.appendChild(
            createSvgElement('rect', {
              x: x + (segmentIndex % 6) * 7,
              y: 18 + streamIndex * rowHeight + Math.floor(segmentIndex / 6) * 9 + 4,
              width: 6,
              height: 7,
              rx: 1,
              fill: STATUS_COLORS[segment.status]
            })
          );
        });
      });
    });
    this.elements.lanesContainer.replaceChildren(svg);
  }

  renderWindowChart(summary) {
    const history = summary.windowHistory;
    this.windowChart.data.labels = history.map((entry) => String(entry.round));
    const protocol = TRANSPORT_PROTOCOLS[this.selectedProtocolId];
    if (!protocol.isReliable) {
      this.windowChart.data.datasets = [];
      this.elements.windowNote.textContent = tr('UDP no tiene ventana de congestión: envía lo que le da la aplicación aunque se pierda.', 'UDP has no congestion window: it sends whatever the application gives it even if it is lost.');
    } else {
      const pathCount = protocol.pathRecovery === PATH_RECOVERY.ROUTING ? 1 : summary.paths.length;
      this.windowChart.data.datasets = summary.paths.slice(0, pathCount).map((path, pathIndex) => ({
        label: tr(`cwnd camino ${path.label}`, `cwnd path ${path.label}`),
        data: history.map((entry) => entry.windows[pathIndex]),
        borderColor: pathIndex === 0 ? PROTOCOL_COLORS[this.selectedProtocolId] : '#7A8794',
        borderDash: pathIndex === 0 ? [] : [5, 4],
        pointRadius: 0,
        borderWidth: 2,
        stepped: true
      }));
      this.elements.windowNote.textContent = WINDOW_NOTES[protocol.pathRecovery];
    }
    this.windowChart.update('none');
  }

  renderComparison(summaries) {
    this.elements.comparisonTableBody.replaceChildren(
      ...Object.entries(summaries).map(([protocolId, summary]) => {
        const totals = summary.statsByStream.reduce(
          (accumulated, stats) => ({ delivered: accumulated.delivered + stats.delivered, lost: accumulated.lost + stats.lost, delayed: accumulated.delayed + stats.delayed }),
          { delivered: 0, lost: 0, delayed: 0 }
        );
        const activePath = summary.paths.find((path) => path.label === summary.activePathLabel) || summary.paths[0];
        const delayOf = (streamId) => {
          const average = summary.statsByStream[streamId].averageDelayRounds;
          return average === null ? null : average * activePath.roundTripMs;
        };
        const row = document.createElement('tr');
        row.classList.toggle('is-selected', protocolId === this.selectedProtocolId);
        for (const text of [
          TRANSPORT_PROTOCOLS[protocolId].label,
          TRANSPORT_PROTOCOLS[protocolId].roundTripsBeforeData,
          summary.activePathLabel,
          String(totals.delivered),
          String(totals.lost),
          String(totals.delayed),
          formatMs(delayOf(1)),
          formatMs(delayOf(2))
        ]) {
          const cell = document.createElement('td');
          cell.textContent = text;
          row.appendChild(cell);
        }
        return row;
      })
    );
  }
}
