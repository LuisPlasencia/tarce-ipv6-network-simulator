import { tr } from '../../i18n/language.js';
import { TopologyView } from '../../topology/topologyView.js';
import { PacketRenderer } from '../../visualization/packetRenderer.js';
import { CATEGORY_COLORS } from '../network/messageCatalog.js';
import { BLOCKCHAIN_PRESENTATION } from '../network/blockchainPresentation.js';
import { attachTopologyNodeHelp } from '../../help/topologyNodeHelp.js';
import { describeBlockchainNode } from '../help/blockchainElementHelp.js';
import { formatInteger } from '../ui/blockchainFormat.js';
import { NODE_ROLES } from './nodeRoles.js';
import { MESSAGE_FLOWS } from '../engine/messageFilter.js';

const PEER_STATE_CLASSES = ['peer-online', 'peer-miner', 'peer-attacker', 'peer-focus', 'role-miner', 'role-full-node', 'role-light-client', 'is-behind', 'is-crashed'];
const ROLE_CLASSES = { [NODE_ROLES.MINER]: 'role-miner', [NODE_ROLES.FULL_NODE]: 'role-full-node', [NODE_ROLES.LIGHT_CLIENT]: 'role-light-client', [NODE_ROLES.CRASHED]: 'is-crashed' };
const ADOPTED_FLASH_MS = 1100;
const MINED_FLASH_MS = 1800;
const MAXIMUM_START_DELAY_MS = 2000;
const FLOW_COLORS = { [MESSAGE_FLOWS.OUT]: '#D97706', [MESSAGE_FLOWS.IN]: '#2F5BEA' };
const CONTROL_CATEGORIES = new Set(['maintenance', 'lookup', 'membership', 'transport']);

// The IPv6 graph of the page: terminals coloured by peer state and the messages animated along their IPv6 routes
export class BlockchainStage {
  constructor({ graphElement, canvasElement, topologyDefinition, onNodeSelected }) {
    this.topologyDefinition = topologyDefinition;
    this.view = new TopologyView(graphElement, topologyDefinition, BLOCKCHAIN_PRESENTATION);
    this.renderer = new PacketRenderer(canvasElement, this.view, {
      resolveColor: (transmission) => FLOW_COLORS[transmission.flow] || CATEGORY_COLORS[transmission.category],
      resolveShape: (transmission) => (CONTROL_CATEGORIES.has(transmission.category) ? 'diamond' : 'circle')
    });
    this.peerById = new Map();
    this.roleByTerminalId = new Map();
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
      describeNode: (node) => describeBlockchainNode(node, this.peerById.get(node.id), this.roleByTerminalId.get(node.id))
    });
  }

  // Fades every packet except those of the user's payment
  setPaymentEmphasis(isEmphasized) {
    this.renderer.setEmphasis(isEmphasized ? (transmission) => Boolean(transmission.paymentStage) : null);
  }

  setSpeed(speed) {
    if (speed === this.speed) return;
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

  // Short halos: green when a peer checks a new block and adopts it as its tip, gold when a miner's block enters the chain
  showActivity({ adoptedPeerIds, minerPeerIds }) {
    for (const peerId of adoptedPeerIds) this.view.flashNodeClass(peerId, 'just-adopted', ADOPTED_FLASH_MS);
    for (const peerId of minerPeerIds) this.view.flashNodeClass(peerId, 'just-mined', MINED_FLASH_MS);
  }

  clear() {
    for (const timer of this.pendingTimers) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    this.renderer.clear();
  }

  // Peers hosted on another terminal (Sybils) have no node of their own: they show up on the ring only.
  // With the ledger every terminal also shows its role (icon), its balance and whether it lags behind the best tip
  render(snapshot, { selectedPeerId, minerPeerIds = new Set(), attackerPeerIds = new Set(), roleByTerminalId = new Map(), minerPalette = null }) {
    this.peerById = new Map(snapshot.peers.map((peer) => [peer.peerId, peer]));
    this.roleByTerminalId = roleByTerminalId;
    const coin = snapshot.ledger?.coin;
    const classesByNodeId = {};
    const annotations = {};
    const minerColors = {};
    for (const peer of snapshot.peers.filter((candidate) => !candidate.hostId)) {
      const classes = [];
      if (peer.isOnline) classes.push('peer-online');
      if (peer.isOnline && minerPeerIds.has(peer.peerId)) classes.push('peer-miner');
      if (attackerPeerIds.has(peer.peerId)) classes.push('peer-attacker');
      if (peer.isCrashed) classes.push('is-crashed');
      if (peer.peerId === selectedPeerId) classes.push('peer-focus');
      const roleInfo = roleByTerminalId.get(peer.peerId);
      if (roleInfo) {
        classes.push(ROLE_CLASSES[roleInfo.role]);
        if (roleInfo.isBehind) classes.push('is-behind');
        if (roleInfo.role === NODE_ROLES.MINER && minerPalette) minerColors[peer.peerId] = minerPalette.colorOf(peer.peerId);
      }
      classesByNodeId[peer.peerId] = classes;
      annotations[peer.peerId] = {
        chordId: peer.isOnline || !roleInfo ? peer.chordId : undefined,
        balanceText: peer.isCrashed ? tr('apagado', 'switched off') : roleInfo ? `${formatInteger(roleInfo.balance)} ${coin}` : null
      };
    }
    this.view.setNodeStateClasses(classesByNodeId, PEER_STATE_CLASSES);
    this.view.setNodeDataValues('minerColor', minerColors);
    const signature = JSON.stringify(annotations);
    if (signature !== this.annotationSignature) {
      this.annotationSignature = signature;
      this.view.setNodeAnnotations(annotations);
    }
  }
}
