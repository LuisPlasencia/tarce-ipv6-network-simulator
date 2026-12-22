import { IPV6_PRESENTATION } from '../topology/ipv6Presentation.js';
import { TopologyView } from '../../topology/topologyView.js';
import { CHANGE_TYPES } from '../../topology/topologyDocument.js';
import { PacketRenderer } from '../../visualization/packetRenderer.js';
import { ContainerOverlay } from '../visualization/containerOverlay.js';
import { SliceLaneOverlay } from '../visualization/sliceLaneOverlay.js';
import { AgentFocusOverlay } from '../visualization/agentFocusOverlay.js';
import { JOURNEY_KINDS } from '../engine/journeyStages.js';
import { computeLinkAppearance } from '../visualization/linkAppearance.js';
import { renderLabLegend } from '../visualization/labLegend.js';
import { CONTROL_PROTOCOLS } from '../catalog/protocolCatalog.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { STREAM_COLOR_BY_ID } from '../sctp/sctpCatalog.js';
import { getChunkType } from '../sctp/sctpChunkFields.js';
import { PacketInspector } from '../ui/packetInspector.js';
import { ImmersiveView, FloatingStage, FreezeControl } from '../ui/stageViewModes.js';
import { describeTransmission } from '../inspection/packetDescription.js';
import { LEVEL_FEATURES } from '../levels/labLevels.js';
import { StagePacketInspection } from './stagePacketInspection.js';
import { tr } from '../../i18n/language.js';

const LANES_BACKGROUND_LINK_COLOR = '#D5DDE6';
const MAXIMUM_PACKET_SLOWDOWN = 3;

// Slower simulations also slow the packets down, so that each one can be followed by eye
function computePacketSlowdown(simulatedSecondsPerRealSecond) {
  return simulatedSecondsPerRealSecond < 1 ? Math.min(MAXIMUM_PACKET_SLOWDOWN, 1 / Math.sqrt(simulatedSecondsPerRealSecond)) : 1;
}

function resolveTransmissionColor(transmission, slicePlanView) {
  if (transmission.kind === 'control') {
    return CONTROL_PROTOCOLS[transmission.protocolId].color;
  }
  if (transmission.kind === 'sctp') {
    const firstChunk = transmission.sctpPacket.chunks.find((chunk) => chunk.type === 'DATA') || transmission.sctpPacket.chunks[0];
    return firstChunk.type === 'DATA' ? STREAM_COLOR_BY_ID[firstChunk.streamId] : getChunkType(firstChunk).color;
  }
  const slice = slicePlanView.getSlice(transmission.sliceId);
  return slice ? slice.color : '#7A8794';
}

function isDiamond(transmission) {
  return transmission.kind === 'control' || (transmission.kind === 'sctp' && !transmission.sctpPacket.chunks.some((chunk) => chunk.type === 'DATA'));
}

// Everything drawn over the network: graph, packets, containers, slice lanes, legend, packet inspection
// and the ways of looking at it (freeze, full screen, floating mini view)
export class LabStage {
  constructor({ elements, topologyDocument, getSnapshot, getSettings, onFreezeChange, onShowPacketDetails, isFloatingAllowed }) {
    this.elements = elements;
    this.topologyDocument = topologyDocument;
    this.getSnapshot = getSnapshot;
    this.getSettings = getSettings;
    this.visibleLayers = { user: true, control: true, lanes: false };
    this.levelFeatures = new Set();
    this.isSctpLevel = false;

    this.topologyView = new TopologyView(elements.topologyContainer, topologyDocument.definition, IPV6_PRESENTATION);
    // Registered before the editor so the graph is already updated when the editor reacts to the same change
    topologyDocument.onChange((changeType) => {
      if (changeType !== CHANGE_TYPES.POSITION) {
        this.topologyView.renderDefinition(topologyDocument.definition);
      }
    });
    this.packetRenderer = new PacketRenderer(elements.packetCanvas, this.topologyView, {
      resolveColor: (transmission) => resolveTransmissionColor(transmission, getSlicePlanView(this.getSettings() && this.getSettings().slicePlan)),
      resolveShape: (transmission) => (isDiamond(transmission) ? 'diamond' : 'circle')
    });
    this.containerOverlay = new ContainerOverlay(elements.containerCanvas, this.topologyView);
    this.laneOverlay = new SliceLaneOverlay(elements.laneCanvas, this.topologyView);
    this.laneOverlay.setLinks(topologyDocument.definition.links);
    this.agentFocusOverlay = new AgentFocusOverlay(elements.agentCanvas, this.topologyView, {
      findLink: (linkId) => topologyDocument.definition.links.find((link) => link.id === linkId)
    });

    this.freezeControl = new FreezeControl({ button: elements.freezeButton, banner: elements.freezeBanner, onFreezeChange: (isFrozen) => this.handleFreezeChange(isFrozen, onFreezeChange) });
    this.packetInspector = new PacketInspector({
      tooltipElement: elements.packetTooltip,
      cardElement: elements.packetCard,
      onShowHeaders: onShowPacketDetails,
      onClose: () => this.packetRenderer.setSelectedTransmission(null)
    });
    this.packetInspection = new StagePacketInspection({
      stageElement: elements.graph,
      packetRenderer: this.packetRenderer,
      packetInspector: this.packetInspector,
      freezeControl: this.freezeControl,
      describeHit: (hit) =>
        describeTransmission({ transmission: hit.transmission, hopIndex: hit.hopIndex, snapshot: this.getSnapshot(), nodesById: this.getNodesById() })
    });
    this.immersiveView = new ImmersiveView({
      workspaceElement: elements.workspace,
      toggleButton: elements.fullscreenButton,
      observatoryToggleButton: elements.observatoryToggle
    });
    new FloatingStage({
      slotElement: elements.stageSlot,
      stageElement: elements.stage,
      returnButton: elements.floatingReturnButton,
      closeButton: elements.floatingCloseButton,
      isAllowed: () => !this.immersiveView.isImmersive && isFloatingAllowed()
    });
  }

  handleFreezeChange(isFrozen, onFreezeChange) {
    this.packetRenderer.setFrozen(isFrozen);
    if (!isFrozen) {
      this.packetInspection.reset();
    }
    onFreezeChange(isFrozen);
  }

  getNodesById() {
    return new Map(this.topologyDocument.definition.nodes.map((node) => [node.id, node]));
  }

  get isFrozen() {
    return this.freezeControl.isFrozen;
  }

  setFrozen(isFrozen) {
    this.freezeControl.setFrozen(isFrozen);
  }

  isPointerOnPacket() {
    return this.packetInspection.isPointerOnPacket();
  }

  // Which layers and legend entries the current level shows
  configureForLevel(level) {
    this.levelFeatures = new Set(level.features);
    this.isSctpLevel = level.observatoryTabs.includes('sctp');
    if (!this.levelFeatures.has(LEVEL_FEATURES.LANES)) {
      this.setLayerVisible('lanes', false);
    }
    this.renderLegend();
  }

  renderLegend() {
    const settings = this.getSettings();
    renderLabLegend(this.elements.legend, {
      onVisibilityChange: (layer, isVisible) => this.setLayerVisible(layer, isVisible),
      slices: getSlicePlanView(settings && settings.slicePlan).slices,
      visibleLayers: this.visibleLayers,
      showControlPlane: this.levelFeatures.has(LEVEL_FEATURES.CONTROL_PLANE),
      showLanes: this.levelFeatures.has(LEVEL_FEATURES.LANES),
      showContainers: this.levelFeatures.has(LEVEL_FEATURES.CONTAINERS),
      showSctp: this.isSctpLevel
    });
  }

  setLayerVisible(layer, isVisible) {
    this.visibleLayers[layer] = isVisible;
    if (layer === 'lanes') {
      this.laneOverlay.setVisible(isVisible);
      this.applyLinkAppearance();
    }
  }

  setPlayback({ isRunning, speed }) {
    this.elements.stagePlayButton.textContent = isRunning ? tr('Pausar', 'Pause') : tr('Iniciar', 'Start');
    this.packetRenderer.setAnimationSlowdown(computePacketSlowdown(speed));
    this.containerOverlay.setPlayback({ isRunning, simulatedSecondsPerRealSecond: speed });
  }

  addTransmissions(transmissions) {
    if (this.freezeControl.isFrozen) {
      return;
    }
    this.packetRenderer.addTransmissions(
      transmissions.filter((transmission) => transmission.kind === 'sctp' || this.visibleLayers[transmission.kind === 'control' ? 'control' : 'user'])
    );
  }

  setTime(text) {
    this.elements.time.textContent = text;
  }

  applyLinkAppearance() {
    const snapshot = this.getSnapshot();
    if (!snapshot) {
      return;
    }
    const appearanceByLinkId = computeLinkAppearance(snapshot.links);
    // With lanes on, the links fade into the background so that the coloured lanes stand out
    if (this.visibleLayers.lanes) {
      for (const appearance of Object.values(appearanceByLinkId)) {
        appearance.color = LANES_BACKGROUND_LINK_COLOR;
      }
    }
    this.topologyView.setLinkAppearance(appearanceByLinkId);
  }

  applySnapshot(snapshot) {
    this.applyLinkAppearance();
    this.laneOverlay.update(snapshot.links, getSlicePlanView(snapshot.settings.slicePlan).slices);
    if (!this.isSctpLevel) {
      this.topologyView.setNodeAnnotations(
        Object.fromEntries(Object.entries(snapshot.accesses).map(([accessId, access]) => [accessId, tr(`uso ${Math.round(access.utilization * 100)} %`, `use ${Math.round(access.utilization * 100)} %`)]))
      );
    }
    const cloudNode = this.topologyDocument.definition.nodes.find((node) => node.type === 'cloud');
    this.containerOverlay.update(snapshot.cluster, cloudNode ? cloudNode.id : null);
  }

  // What the guided journey points at: the container being deployed or the target of an agent's decision
  setJourney(journey) {
    this.containerOverlay.setFollowedPod(journey?.podId ?? null);
    this.agentFocusOverlay.show(journey?.kind === JOURNEY_KINDS.AGENTS ? journey : null);
  }

  setEmphasizedSlice(sliceId) {
    this.packetRenderer.setEmphasis(sliceId ? (transmission) => transmission.kind === 'user' && transmission.sliceId === sliceId : null);
    this.laneOverlay.setEmphasizedSlice(sliceId);
  }

  highlightElement(elementId) {
    this.topologyView.highlightElement(elementId);
  }

  // Called when a new network or level starts
  reset() {
    this.freezeControl.setFrozen(false);
    this.packetRenderer.clear();
    this.containerOverlay.clear();
    this.laneOverlay.clear();
    this.laneOverlay.setLinks(this.topologyDocument.definition.links);
    this.topologyView.resetLinkLoads();
    this.topologyView.setNodeAnnotations({});
    this.setTime('0 s');
  }
}
