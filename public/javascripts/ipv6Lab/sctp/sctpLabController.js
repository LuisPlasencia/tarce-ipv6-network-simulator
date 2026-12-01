import { SeededRandom } from '../../shared/seededRandom.js';
import { SctpAssociation, ENDPOINT_ROLES } from './sctpAssociation.js';
import { computeSctpPaths } from './sctpPaths.js';

const BASE_TICK_INTERVAL_MS = 1400;
const SCTP_SEED = 11;

// Runs the SCTP association of level 3 in real time: its own clock (ticks), packets drawn over the network,
// and the controls and analyser panels
export class SctpLabController {
  constructor({ controlsPanel, detailsPanel, onTransmissions, onLinkStateChange }) {
    this.controlsPanel = controlsPanel;
    this.detailsPanel = detailsPanel;
    this.onTransmissions = onTransmissions;
    this.onLinkStateChange = onLinkStateChange;
    this.definition = null;
    this.failedLinkIds = new Set();
    this.association = null;
    this.isActive = false;
    this.isRunning = false;
    this.speed = 1;
    this.timerId = null;
    controlsPanel.bindActions({
      onOpenToggle: () => this.toggleAssociation(),
      onSendMessage: (streamId) => this.runAction(() => this.association.enqueueMessage(streamId)),
      onAutoTrafficChange: (isEnabled) => this.runAction(() => this.association.setAutoTraffic(isEnabled)),
      onLoseNextPacket: () => this.runAction(() => this.association.loseNextDataPacket()),
      onPrimaryPathToggle: () => this.togglePrimaryPath()
    });
  }

  findEndpoints() {
    const accessNodes = this.definition.nodes.filter((node) => node.type === 'access');
    const client = accessNodes.find((node) => node.accessTechnology === '5g') || accessNodes[0];
    const server = this.definition.nodes.find((node) => node.type === 'server');
    return { client, server };
  }

  computePaths() {
    const { client, server } = this.findEndpoints();
    return client && server ? computeSctpPaths(this.definition, client.id, server.id, this.failedLinkIds) : [];
  }

  setDefinition(definition) {
    this.definition = definition;
    this.failedLinkIds = new Set();
    this.association = new SctpAssociation({ paths: this.computePaths(), random: new SeededRandom(SCTP_SEED) });
    this.render();
  }

  setFailedLinks(failedLinkIds) {
    this.failedLinkIds = new Set(failedLinkIds);
    if (this.association) {
      this.association.updatePaths(this.computePaths());
      this.render();
    }
  }

  setActive(isActive) {
    this.isActive = isActive;
    this.updateTimer();
  }

  setPlayback({ isRunning, speed }) {
    this.isRunning = isRunning;
    this.speed = speed;
    this.updateTimer();
  }

  updateTimer() {
    clearInterval(this.timerId);
    this.timerId = null;
    if (this.isActive && this.isRunning && this.association) {
      this.timerId = setInterval(() => this.step(), BASE_TICK_INTERVAL_MS / this.speed);
    }
  }

  runAction(action) {
    if (this.association) {
      action();
      this.render();
    }
  }

  toggleAssociation() {
    this.runAction(() => {
      if (this.association.state === 'closed') {
        this.association.open();
        this.publish(this.association.sentThisTick);
      } else {
        this.association.close();
      }
    });
  }

  // Cuts (or restores) the first link that only the primary path uses, through the same path as the traffic tab
  togglePrimaryPath() {
    const paths = this.association ? this.association.pathManager.paths : [];
    if (paths.length === 0) {
      return;
    }
    const secondaryLinkIds = new Set(paths[1] ? paths[1].linkIds : []);
    const exclusiveLinkId = paths[0].linkIds.find((linkId) => !secondaryLinkIds.has(linkId)) || paths[0].linkIds[0];
    this.onLinkStateChange(exclusiveLinkId, this.failedLinkIds.has(exclusiveLinkId));
  }

  step() {
    this.publish(this.association.step());
    this.render();
  }

  publish(packets) {
    const paths = this.association.pathManager.paths;
    this.onTransmissions(
      packets
        .filter((packet) => paths[packet.pathIndex])
        .map((packet) => {
          const path = paths[packet.pathIndex];
          const isFromGnb = packet.from === ENDPOINT_ROLES.GNB;
          return {
            kind: 'sctp',
            sctpPacket: packet,
            nodePath: isFromGnb ? [...path.nodeIds] : [...path.nodeIds].reverse(),
            hopDelaysMs: isFromGnb ? [...path.hopDelaysMs] : [...path.hopDelaysMs].reverse(),
            dropped: Boolean(packet.lossCause)
          };
        })
    );
  }

  getPacket(packetId) {
    const entry = this.association ? this.association.log.find((logEntry) => logEntry.packet.id === packetId) : null;
    return entry ? entry.packet : null;
  }

  render() {
    if (!this.association) {
      return;
    }
    const snapshot = this.association.getSnapshot();
    this.controlsPanel.update(snapshot, this.failedLinkIds.size > 0);
    this.detailsPanel.update(snapshot);
  }
}
