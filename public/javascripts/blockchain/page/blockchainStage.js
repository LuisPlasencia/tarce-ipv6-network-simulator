import { TopologyView } from '../../topology/topologyView.js';
import { PacketRenderer } from '../../visualization/packetRenderer.js';
import { CATEGORY_COLORS } from '../network/messageCatalog.js';
import { BLOCKCHAIN_PRESENTATION } from '../network/blockchainPresentation.js';
import { attachTopologyNodeHelp } from '../../help/topologyNodeHelp.js';
import { describeBlockchainNode } from '../help/blockchainElementHelp.js';

const PEER_STATE_CLASSES = ['peer-online', 'peer-miner', 'peer-attacker', 'peer-focus'];
const MAXIMUM_START_DELAY_MS = 2000;
const CONTROL_CATEGORIES = new Set(['maintenance', 'lookup', 'membership', 'transport']);

// The IPv6 graph of the page: terminals coloured by peer state and the messages animated along their IPv6 routes
export class BlockchainStage {
  constructor({ graphElement, canvasElement, topologyDefinition, onNodeSelected }) {
    this.topologyDefinition = topologyDefinition;
    this.view = new TopologyView(graphElement, topologyDefinition, BLOCKCHAIN_PRESENTATION);
    this.renderer = new PacketRenderer(canvasElement, this.view, {
      resolveColor: (transmission) => CATEGORY_COLORS[transmission.category],
      resolveShape: (transmission) => (CONTROL_CATEGORIES.has(transmission.category) ? 'diamond' : 'circle')
    });
    this.peerById = new Map();
    this.speed = 1;
    this.pendingTimers = new Set();
    this.view.onNodeTap((nodeId) => {
      if (this.peerById.get(nodeId)?.isOnline) {
        onNodeSelected(nodeId);
      }
    });
    attachTopologyNodeHelp({
      topologyView: this.view,
      getNode: (nodeId) => topologyDefinition.nodes.find((node) => node.id === nodeId),
      describeNode: (node) => describeBlockchainNode(node, this.peerById.get(node.id))
    });
  }

  setSpeed(speed) {
    this.speed = speed;
    this.renderer.setAnimationSlowdown(speed < 1 ? Math.min(3, 1 / speed) : 1);
  }

  // Handshake replies and queued data start later in simulated time; the animation waits for them
  addTransmissions(transmissions) {
    for (const transmission of transmissions) {
      const delayMs = Math.min(MAXIMUM_START_DELAY_MS, (transmission.startDelaySeconds * 1000) / this.speed);
      if (delayMs < 5) {
        this.renderer.addTransmissions([transmission]);
        continue;
      }
      const timer = setTimeout(() => {
        this.pendingTimers.delete(timer);
        this.renderer.addTransmissions([transmission]);
      }, delayMs);
      this.pendingTimers.add(timer);
    }
  }

  clear() {
    for (const timer of this.pendingTimers) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    this.renderer.clear();
  }

  // Peers hosted on another terminal (Sybils) have no node of their own: they show up on the ring only
  render(snapshot, { selectedPeerId, minerPeerIds = new Set(), attackerPeerIds = new Set() }) {
    this.peerById = new Map(snapshot.peers.map((peer) => [peer.peerId, peer]));
    const classesByNodeId = {};
    const annotations = {};
    for (const peer of snapshot.peers.filter((candidate) => !candidate.hostId)) {
      const classes = [];
      if (peer.isOnline) classes.push('peer-online');
      if (peer.isOnline && minerPeerIds.has(peer.peerId)) classes.push('peer-miner');
      if (attackerPeerIds.has(peer.peerId)) classes.push('peer-attacker');
      if (peer.peerId === selectedPeerId) classes.push('peer-focus');
      classesByNodeId[peer.peerId] = classes;
      annotations[peer.peerId] = peer.chordId;
    }
    this.view.setNodeStateClasses(classesByNodeId, PEER_STATE_CLASSES);
    const signature = JSON.stringify(annotations);
    if (signature !== this.annotationSignature) {
      this.annotationSignature = signature;
      this.view.setNodeAnnotations(annotations);
    }
  }
}
