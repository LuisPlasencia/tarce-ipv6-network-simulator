import { IPV6_EDITOR_PROFILE, fetchIpv6Topology } from '../ipv6Lab/topology/ipv6EditorProfile.js';
import { IPV6_TOPOLOGY_PROFILE } from '../ipv6Lab/topology/ipv6TopologyProfile.js';
import { IPV6_PRESENTATION } from '../ipv6Lab/topology/ipv6Presentation.js';
import { validateIpv6Topology } from '../ipv6Lab/topology/ipv6TopologyValidator.js';
import { TopologyDocument, CHANGE_TYPES } from '../topology/topologyDocument.js';
import { TopologyView } from '../topology/topologyView.js';
import { PacketRenderer } from '../visualization/packetRenderer.js';
import { ContainerOverlay } from '../ipv6Lab/visualization/containerOverlay.js';
import { computeLinkAppearance } from '../ipv6Lab/visualization/linkAppearance.js';
import { renderLabLegend } from '../ipv6Lab/visualization/labLegend.js';
import { SliceLaneOverlay } from '../ipv6Lab/visualization/sliceLaneOverlay.js';
import { LabClient } from '../ipv6Lab/engine/labClient.js';
import { createDefaultLabSettings } from '../ipv6Lab/catalog/labSettings.js';
import { SLICE_BY_ID } from '../ipv6Lab/catalog/sliceCatalog.js';
import { CONTROL_PROTOCOLS } from '../ipv6Lab/catalog/protocolCatalog.js';
import { LabControls } from '../ipv6Lab/ui/labControls.js';
import { TrafficPanel } from '../ipv6Lab/ui/trafficPanel.js';
import { SliceDashboard } from '../ipv6Lab/ui/sliceDashboard.js';
import { ClusterPanel } from '../ipv6Lab/ui/clusterPanel.js';
import { AgentTimeline } from '../ipv6Lab/ui/agentTimeline.js';
import { ControlPlanePanel } from '../ipv6Lab/ui/controlPlanePanel.js';
import { PacketDissectorPanel } from '../ipv6Lab/ui/packetDissectorPanel.js';
import { TransportLabPanel } from '../ipv6Lab/transport/transportLabPanel.js';
import { SliceStrip } from '../ipv6Lab/ui/sliceStrip.js';
import { ResourceOccupancyPanel } from '../ipv6Lab/ui/resourceOccupancyPanel.js';
import { PacketInspector } from '../ipv6Lab/ui/packetInspector.js';
import { ImmersiveView, FloatingStage, FreezeControl } from '../ipv6Lab/ui/stageViewModes.js';
import { RESOURCE_KINDS, buildResourceView, findBusiestLinkId } from '../ipv6Lab/inspection/resourceOccupancyView.js';
import { describeTransmission } from '../ipv6Lab/inspection/packetDescription.js';
import { applyIpv6Calibration } from '../ipv6Lab/calibration/ipv6CalibrationProfile.js';
import { takeRequestedIpv6CalibrationProfile } from '../ipv6Lab/calibration/ipv6CalibrationStore.js';
import { ModeTabs } from '../ui/modeTabs.js';
import { StatusMessage } from '../ui/statusMessage.js';
import { TopologyEditor } from '../editor/topologyEditor.js';

const DEFAULT_TOPOLOGY_ID = 'operador-multiacceso';
const SIDE_MODES = { SIMULATION: 'simulation', TRAFFIC: 'traffic', EDITOR: 'editor' };
const OBSERVATORY_MODES = ['slices', 'cloud', 'agents', 'control', 'packet', 'transport'];
const INVALID_TOPOLOGY_MESSAGE = 'La red tiene errores. Revísalos en el editor de red antes de simular.';
const LANES_BACKGROUND_LINK_COLOR = '#D5DDE6';
const MAXIMUM_PACKET_SLOWDOWN = 3;
const PACKET_HIT_DISTANCE_PX = 9;

const byId = (elementId) => document.getElementById(elementId);

// Slower simulations also slow the packets down, so that each one can be followed by eye
function computePacketSlowdown(simulatedSecondsPerRealSecond) {
  return simulatedSecondsPerRealSecond < 1 ? Math.min(MAXIMUM_PACKET_SLOWDOWN, 1 / Math.sqrt(simulatedSecondsPerRealSecond)) : 1;
}

function captureDemands(definition) {
  return Object.fromEntries(
    definition.nodes.filter((node) => node.type === 'access').map((node) => [node.id, { ...node.demandMbpsByType }])
  );
}

async function initializeIpv6LabPage() {
  const topologyContainer = byId('topology-view');
  let initialTopologyDefinition;
  try {
    initialTopologyDefinition = await fetchIpv6Topology(DEFAULT_TOPOLOGY_ID);
  } catch (error) {
    topologyContainer.textContent = 'No se ha podido cargar la red de ejemplo.';
    console.error(error);
    return;
  }

  const topologyDocument = new TopologyDocument(initialTopologyDefinition, IPV6_TOPOLOGY_PROFILE);
  const topologyView = new TopologyView(topologyContainer, topologyDocument.definition, IPV6_PRESENTATION);
  // Registered before the editor so the graph is already updated when the editor reacts to the same change
  topologyDocument.onChange((changeType) => {
    if (changeType !== CHANGE_TYPES.POSITION) {
      topologyView.renderDefinition(topologyDocument.definition);
    }
  });
  const getNodesById = () => new Map(topologyDocument.definition.nodes.map((node) => [node.id, node]));
  const getLinksById = () => new Map(topologyDocument.definition.links.map((link) => [link.id, link]));
  const getCloudNodeId = () => (topologyDocument.definition.nodes.find((node) => node.type === 'cloud') || {}).id || null;

  const packetRenderer = new PacketRenderer(byId('packet-layer'), topologyView, {
    resolveColor: (transmission) =>
      transmission.kind === 'control' ? CONTROL_PROTOCOLS[transmission.protocolId].color : SLICE_BY_ID[transmission.sliceId].color,
    resolveShape: (transmission) => (transmission.kind === 'control' ? 'diamond' : 'circle')
  });
  const containerOverlay = new ContainerOverlay(byId('container-layer'), topologyView);
  const laneOverlay = new SliceLaneOverlay(byId('lane-layer'), topologyView);
  laneOverlay.setLinks(topologyDocument.definition.links);
  const labStatus = new StatusMessage(byId('lab-status'));
  const visiblePlanes = { user: true, control: true, lanes: false };

  let settings = createDefaultLabSettings();
  let isRunning = false;
  let currentSideMode = SIDE_MODES.SIMULATION;
  let lastSettingsVersion = -1;
  let initialDemandsByAccess = captureDemands(topologyDocument.definition);
  let latestSnapshot = null;
  let focusedResource = null;
  let wasRunningBeforeFreeze = false;
  let lastPointerPoint = null;

  const applyLinkAppearance = () => {
    if (!latestSnapshot) {
      return;
    }
    const appearanceByLinkId = computeLinkAppearance(latestSnapshot.links);
    // With lanes on, the links fade into the background so that the coloured lanes stand out
    if (visiblePlanes.lanes) {
      for (const appearance of Object.values(appearanceByLinkId)) {
        appearance.color = LANES_BACKGROUND_LINK_COLOR;
      }
    }
    topologyView.setLinkAppearance(appearanceByLinkId);
  };

  renderLabLegend(byId('lab-legend'), {
    onVisibilityChange: (layer, isVisible) => {
      visiblePlanes[layer] = isVisible;
      if (layer === 'lanes') {
        laneOverlay.setVisible(isVisible);
        applyLinkAppearance();
      }
    }
  });

  const sliceStrip = new SliceStrip({
    cardsContainer: byId('slice-cards'),
    modeElement: byId('slice-mode'),
    onHighlightChange: (sliceId) => {
      packetRenderer.setEmphasis(sliceId ? (transmission) => transmission.kind !== 'control' && transmission.sliceId === sliceId : null);
      laneOverlay.setEmphasizedSlice(sliceId);
    }
  });
  const resourceOccupancyPanel = new ResourceOccupancyPanel(byId('resource-occupancy'));

  const renderSliceInsight = () => {
    if (!latestSnapshot) {
      return;
    }
    const resource = focusedResource || { kind: RESOURCE_KINDS.LINK, id: findBusiestLinkId(latestSnapshot) };
    const focusView = buildResourceView({ resource, snapshot: latestSnapshot, nodesById: getNodesById(), linksById: getLinksById() });
    sliceStrip.update({ snapshot: latestSnapshot, focusView });
    resourceOccupancyPanel.render(focusView);
    topologyView.highlightElement(focusView ? focusView.id : null);
  };

  const focusResource = (resource) => {
    if (currentSideMode === SIDE_MODES.EDITOR || isPointerOnPacket()) {
      return;
    }
    focusedResource = resource;
    renderSliceInsight();
  };
  topologyView.onLinkTap((linkId) => focusResource({ kind: RESOURCE_KINDS.LINK, id: linkId }));
  topologyView.onNodeTap((nodeId) => {
    const node = topologyDocument.getNode(nodeId);
    if (node && node.type === 'access') {
      focusResource({ kind: RESOURCE_KINDS.ACCESS, id: nodeId });
    }
  });

  const labClient = new LabClient({
    onReady: () => {},
    onTick: (tick) => {
      // Ticks already in flight when the editor opens refer to the old network and are ignored
      if (currentSideMode === SIDE_MODES.EDITOR) {
        return;
      }
      if (!freezeControl.isFrozen) {
        packetRenderer.addTransmissions(tick.transmissions.filter((transmission) => visiblePlanes[transmission.kind === 'control' ? 'control' : 'user']));
      }
      byId('lab-time').textContent = `${tick.currentTime.toFixed(1)} s`;
      if (tick.snapshot) {
        applySnapshot(tick.snapshot);
      }
    }
  });

  const showSettingsEverywhere = () => {
    labControls.showSettings(settings);
    sliceDashboard.showSettings(settings);
  };

  const applySnapshot = (snapshot) => {
    const nodesById = getNodesById();
    latestSnapshot = snapshot;
    applyLinkAppearance();
    laneOverlay.update(snapshot.links);
    topologyView.setNodeAnnotations(
      Object.fromEntries(Object.entries(snapshot.accesses).map(([accessId, access]) => [accessId, `uso ${Math.round(access.utilization * 100)} %`]))
    );
    containerOverlay.update(snapshot.cluster, getCloudNodeId());
    if (snapshot.settingsVersion !== lastSettingsVersion) {
      lastSettingsVersion = snapshot.settingsVersion;
      settings = snapshot.settings;
      showSettingsEverywhere();
    }
    sliceDashboard.update(snapshot, nodesById);
    trafficPanel.showAccessSnapshots(snapshot.accesses);
    clusterPanel.update(snapshot.cluster);
    agentTimeline.update(snapshot.agents, settings.zeroTouchEnabled);
    controlPlanePanel.update(snapshot.control);
    packetDissector.update(snapshot, nodesById);
    transportPanel.updateNetwork(snapshot.links);
    renderSliceInsight();
  };

  const setRunning = (shouldRun) => {
    isRunning = shouldRun;
    if (shouldRun) {
      labClient.start();
    } else {
      labClient.pause();
    }
    labControls.setRunning(shouldRun);
    byId('stage-play-button').textContent = shouldRun ? 'Pausar' : 'Iniciar';
    containerOverlay.setPlayback({ isRunning: shouldRun, simulatedSecondsPerRealSecond: labControls.getSpeed() });
  };

  const setLinkState = (linkId, isUp) => {
    trafficPanel.markLinkState(linkId, isUp);
    labClient.setLinkState(linkId, isUp);
    transportPanel.setFailedLinks(trafficPanel.failedLinkIds);
  };

  // Returns false when the network cannot be simulated
  const restartLab = () => {
    freezeControl.setFrozen(false);
    packetRenderer.clear();
    containerOverlay.clear();
    laneOverlay.clear();
    laneOverlay.setLinks(topologyDocument.definition.links);
    latestSnapshot = null;
    focusedResource = null;
    topologyView.resetLinkLoads();
    sliceDashboard.clear();
    trafficPanel.resetLinkFailures();
    trafficPanel.setDefinition(topologyDocument.definition);
    transportPanel.setFailedLinks([]);
    transportPanel.setDefinition(topologyDocument.definition);
    lastSettingsVersion = -1;
    byId('lab-time').textContent = '0 s';
    if (!validateIpv6Topology(topologyDocument.definition).isValid()) {
      setRunning(false);
      labStatus.show(INVALID_TOPOLOGY_MESSAGE);
      return false;
    }
    if (labStatus.isShowingError()) {
      labStatus.hide();
    }
    labClient.configure(topologyDocument.toDefinition(), settings);
    return true;
  };

  const updateSettings = (changes) => {
    settings = { ...settings, ...changes };
    labClient.updateSettings(changes);
    showSettingsEverywhere();
  };

  const setDemand = (accessId, trafficTypeId, demandMbps) => {
    const accessNode = topologyDocument.getNode(accessId);
    topologyDocument.updateNode(accessId, { demandMbpsByType: { ...accessNode.demandMbpsByType, [trafficTypeId]: demandMbps } });
    labClient.setDemand(accessId, trafficTypeId, demandMbps);
  };

  const labControls = new LabControls({
    elements: {
      playPauseButton: byId('play-pause-button'),
      resetButton: byId('reset-button'),
      speedSelect: byId('speed-select'),
      modeContainer: byId('slicing-mode-options'),
      optionsContainer: byId('lab-options'),
      loadInput: byId('load-input'),
      loadOutput: byId('load-output'),
      scenarioContainer: byId('scenario-buttons')
    },
    onPlayToggle: () => togglePlay(),
    onReset: restartLab,
    onSpeedChange: (speed) => {
      labClient.setSpeed(speed);
      packetRenderer.setAnimationSlowdown(computePacketSlowdown(speed));
      containerOverlay.setPlayback({ isRunning, simulatedSecondsPerRealSecond: speed });
    },
    onSettingsChange: updateSettings,
    onScenario: (scenario) => {
      for (const accessNode of topologyDocument.definition.nodes.filter((node) => node.type === 'access')) {
        for (const [trafficTypeId, multiplier] of Object.entries(scenario.multiplierByType)) {
          setDemand(accessNode.id, trafficTypeId, Math.round(initialDemandsByAccess[accessNode.id][trafficTypeId] * multiplier));
        }
      }
      trafficPanel.renderDemandSliders();
      labStatus.show(`Escenario aplicado: ${scenario.label}.`, 'info');
    },
    onRestoreTraffic: () => {
      for (const [accessId, demands] of Object.entries(initialDemandsByAccess)) {
        for (const [trafficTypeId, demandMbps] of Object.entries(demands)) {
          setDemand(accessId, trafficTypeId, demandMbps);
        }
      }
      trafficPanel.renderDemandSliders();
      labStatus.hide();
    }
  });

  const trafficPanel = new TrafficPanel({
    elements: {
      accessSelect: byId('access-select'),
      demandContainer: byId('demand-controls'),
      accessDetailContainer: byId('access-detail'),
      linkSelect: byId('link-select'),
      linkToggleButton: byId('link-toggle-button'),
      failedLinksText: byId('failed-links-text')
    },
    onDemandChange: setDemand,
    onLinkStateChange: setLinkState
  });

  const sliceDashboard = new SliceDashboard({
    tableBody: byId('slice-table-body'),
    accessMatrixContainer: byId('access-sla-matrix'),
    chartCanvas: byId('slice-latency-chart'),
    onSharesChange: (sliceSharePercent) => updateSettings({ sliceSharePercent })
  });
  const clusterPanel = new ClusterPanel({
    nodesContainer: byId('cluster-nodes'),
    cloudContainer: byId('cloud-pods'),
    catalogContainer: byId('microservice-catalog'),
    eventsList: byId('cluster-events')
  });
  const agentTimeline = new AgentTimeline({ listElement: byId('agent-cards'), guardrailsElement: byId('agent-guardrails') });
  const controlPlanePanel = new ControlPlanePanel({
    summaryElement: byId('plane-summary'),
    controlTableBody: byId('control-protocol-table'),
    userTableBody: byId('user-protocol-table'),
    ladderContainer: byId('signaling-ladder'),
    logList: byId('signaling-log')
  });
  const packetDissector = new PacketDissectorPanel({
    flowSelect: byId('dissector-flow-select'),
    hopList: byId('dissector-hops'),
    routeSummary: byId('dissector-summary'),
    layersContainer: byId('dissector-layers')
  });
  const transportPanel = new TransportLabPanel({
    elements: {
      protocolContainer: byId('transport-protocols'),
      sourceSelect: byId('transport-source'),
      destinationSelect: byId('transport-destination'),
      startButton: byId('transport-restart'),
      lossStreamSelect: byId('transport-loss-stream'),
      lossButton: byId('transport-loss-button'),
      cutButton: byId('transport-cut-button'),
      pathsContainer: byId('transport-paths'),
      handshakeContainer: byId('transport-handshake'),
      handshakeNotes: byId('transport-handshake-notes'),
      lanesContainer: byId('transport-lanes'),
      windowChartCanvas: byId('transport-window-chart'),
      windowNote: byId('transport-window-note'),
      comparisonTableBody: byId('transport-comparison-body'),
      eventsList: byId('transport-events'),
      propertiesList: byId('transport-properties')
    },
    onLinkStateChange: setLinkState
  });

  const enterEditor = () => {
    currentSideMode = SIDE_MODES.EDITOR;
    freezeControl.setFrozen(false);
    setRunning(false);
    topologyView.highlightElement(null);
    packetRenderer.clear();
    topologyView.resetLinkLoads();
    topologyEditor.setEnabled(true);
  };

  // The editor can only be left with a valid network, which then replaces the simulated one
  const leaveEditor = (targetMode) => {
    if (!topologyEditor.revalidate().isValid()) {
      return false;
    }
    currentSideMode = targetMode;
    topologyEditor.setEnabled(false);
    topologyView.fitToContainer();
    initialDemandsByAccess = captureDemands(topologyDocument.definition);
    restartLab();
    return true;
  };

  const sideTabs = new ModeTabs({
    tabButtonsByMode: {
      [SIDE_MODES.SIMULATION]: byId('simulation-tab'),
      [SIDE_MODES.TRAFFIC]: byId('traffic-tab'),
      [SIDE_MODES.EDITOR]: byId('editor-tab')
    },
    panelsByMode: {
      [SIDE_MODES.SIMULATION]: byId('simulation-panel'),
      [SIDE_MODES.TRAFFIC]: byId('traffic-panel'),
      [SIDE_MODES.EDITOR]: byId('editor-panel')
    },
    onModeRequested: (mode) => {
      if (mode === currentSideMode) {
        return;
      }
      if (mode === SIDE_MODES.EDITOR) {
        enterEditor();
      } else if (currentSideMode === SIDE_MODES.EDITOR) {
        if (!leaveEditor(mode)) {
          return;
        }
      } else {
        currentSideMode = mode;
      }
      sideTabs.show(mode);
    }
  });

  const observatoryTabs = new ModeTabs({
    tabButtonsByMode: Object.fromEntries(OBSERVATORY_MODES.map((mode) => [mode, byId(`${mode}-tab`)])),
    panelsByMode: Object.fromEntries(OBSERVATORY_MODES.map((mode) => [mode, byId(`${mode}-panel`)])),
    onModeRequested: (mode) => {
      observatoryTabs.show(mode);
      transportPanel.setActive(mode === 'transport');
    }
  });

  const freezeControl = new FreezeControl({
    button: byId('freeze-button'),
    banner: byId('freeze-banner'),
    onFreezeChange: (isFrozen) => {
      packetRenderer.setFrozen(isFrozen);
      if (isFrozen) {
        wasRunningBeforeFreeze = isRunning;
        setRunning(false);
      } else {
        packetInspector.hideTooltip();
        packetInspector.hideCard();
        packetRenderer.setSelectedTransmission(null);
        if (wasRunningBeforeFreeze) {
          setRunning(true);
        }
      }
    }
  });

  function togglePlay() {
    if (freezeControl.isFrozen) {
      wasRunningBeforeFreeze = true;
      freezeControl.setFrozen(false);
      return;
    }
    if (!isRunning && labStatus.isShowingError()) {
      return;
    }
    setRunning(!isRunning);
  }
  byId('stage-play-button').addEventListener('click', togglePlay);

  const packetInspector = new PacketInspector({
    tooltipElement: byId('packet-tooltip'),
    cardElement: byId('packet-card'),
    onShowHeaders: (description) => {
      packetDissector.selectFlowHop(description.flowId, description.hop.fromNodeId, description.hop.toNodeId);
      observatoryTabs.show('packet');
      transportPanel.setActive(false);
      immersiveView.setObservatoryOpen(true);
      byId('packet-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    onClose: () => packetRenderer.setSelectedTransmission(null)
  });

  const stageElement = byId('lab-stage');
  const toStagePoint = (event) => {
    const bounds = stageElement.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  function isPointerOnPacket() {
    return Boolean(lastPointerPoint && packetRenderer.findPacketAt(lastPointerPoint, PACKET_HIT_DISTANCE_PX));
  }
  const describeHit = (hit) => describeTransmission({ transmission: hit.transmission, hopIndex: hit.hopIndex, snapshot: latestSnapshot, nodesById: getNodesById() });
  stageElement.addEventListener('pointerdown', (event) => {
    lastPointerPoint = toStagePoint(event);
  });
  stageElement.addEventListener('pointermove', (event) => {
    if (!freezeControl.isFrozen || event.pointerType === 'touch') {
      return;
    }
    const point = toStagePoint(event);
    const hit = packetRenderer.findPacketAt(point, PACKET_HIT_DISTANCE_PX);
    stageElement.classList.toggle('is-over-packet', Boolean(hit));
    if (hit) {
      packetInspector.showTooltip(describeHit(hit), point);
    } else {
      packetInspector.hideTooltip();
    }
  });
  stageElement.addEventListener('pointerleave', () => packetInspector.hideTooltip());
  // Clicking a moving packet freezes the view first, so the card describes what is on screen
  stageElement.addEventListener('click', (event) => {
    if (event.target.closest('.stage-toolbar, .packet-card')) {
      return;
    }
    const hit = packetRenderer.findPacketAt(toStagePoint(event), PACKET_HIT_DISTANCE_PX);
    if (!hit) {
      return;
    }
    freezeControl.setFrozen(true);
    packetInspector.hideTooltip();
    packetRenderer.setSelectedTransmission(hit.transmission);
    packetInspector.showCard(describeHit(hit));
  });

  const immersiveView = new ImmersiveView({
    workspaceElement: byId('lab-workspace'),
    toggleButton: byId('fullscreen-button'),
    observatoryToggleButton: byId('observatory-toggle')
  });
  new FloatingStage({
    slotElement: byId('stage-slot'),
    stageElement,
    returnButton: byId('floating-return-button'),
    closeButton: byId('floating-close-button'),
    isAllowed: () => !immersiveView.isImmersive && currentSideMode !== SIDE_MODES.EDITOR
  });

  const topologyEditor = new TopologyEditor({
    topologyDocument,
    topologyView,
    editorProfile: IPV6_EDITOR_PROFILE,
    elements: {
      toolContainer: byId('tool-grid'),
      toolHint: byId('tool-hint'),
      deleteButton: byId('delete-button'),
      presetSelect: byId('preset-select'),
      loadPresetButton: byId('load-preset-button'),
      importInput: byId('import-input'),
      exportButton: byId('export-button'),
      applyButton: byId('apply-button'),
      propertiesContainer: byId('properties-panel'),
      validationList: byId('validation-list')
    },
    getSimulationSettings: () => settings,
    onSimulationSettingsImported: (simulation) => {
      settings = { ...createDefaultLabSettings(), ...simulation };
      showSettingsEverywhere();
    },
    onApply: () => {
      if (leaveEditor(SIDE_MODES.SIMULATION)) {
        sideTabs.show(SIDE_MODES.SIMULATION);
      }
    }
  });
  topologyEditor.initializePresets(DEFAULT_TOPOLOGY_ID);

  sideTabs.show(SIDE_MODES.SIMULATION);
  observatoryTabs.show('slices');
  showSettingsEverywhere();
  labClient.setSpeed(labControls.getSpeed());
  packetRenderer.setAnimationSlowdown(computePacketSlowdown(labControls.getSpeed()));

  const calibrationProfile = takeRequestedIpv6CalibrationProfile();
  if (calibrationProfile) {
    applyIpv6Calibration(topologyDocument, calibrationProfile);
    initialDemandsByAccess = captureDemands(topologyDocument.definition);
  }
  if (restartLab() && calibrationProfile) {
    labStatus.show(`Tráfico calibrado con datos reales: ${calibrationProfile.sourceDescription}.`, 'info');
  }
}

initializeIpv6LabPage();
