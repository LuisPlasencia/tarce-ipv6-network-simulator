import { IPV6_EDITOR_PROFILE, fetchIpv6Topology, requiresCloud } from '../ipv6Lab/topology/ipv6EditorProfile.js';
import { IPV6_TOPOLOGY_PROFILE } from '../ipv6Lab/topology/ipv6TopologyProfile.js';
import { validateIpv6Topology } from '../ipv6Lab/topology/ipv6TopologyValidator.js';
import { TopologyDocument } from '../topology/topologyDocument.js';
import { LEVEL_BY_ID, FULL_LEVEL_ID, SIDE_TABS, OBSERVATORY_TABS } from '../ipv6Lab/levels/labLevels.js';
import { LabSession } from '../ipv6Lab/page/labSession.js';
import { LabStage } from '../ipv6Lab/page/labStage.js';
import { LevelNavigator } from '../ipv6Lab/page/levelNavigator.js';
import { applyLevelVisibility } from '../ipv6Lab/page/levelVisibility.js';
import { createLevelSettings, mergeImportedSettings } from '../ipv6Lab/page/levelSettings.js';
import { readLevelFromUrl, writeLevelToUrl } from '../ipv6Lab/page/levelUrl.js';
import { PacketFollower } from '../ipv6Lab/page/packetFollower.js';
import { SliceInsightController } from '../ipv6Lab/page/sliceInsightController.js';
import { SlicesTab } from '../ipv6Lab/page/slicesTab.js';
import { ContainersTab } from '../ipv6Lab/page/containersTab.js';
import { GuidedJourney } from '../ipv6Lab/page/guidedJourney.js';
import { LabControls } from '../ipv6Lab/ui/labControls.js';
import { TrafficPanel } from '../ipv6Lab/ui/trafficPanel.js';
import { SliceDashboard } from '../ipv6Lab/ui/sliceDashboard.js';
import { ClusterPanel } from '../ipv6Lab/ui/clusterPanel.js';
import { AgentTimeline } from '../ipv6Lab/ui/agentTimeline.js';
import { AgentConfigurationPanel } from '../ipv6Lab/ui/agentConfigurationPanel.js';
import { ControlPlanePanel } from '../ipv6Lab/ui/controlPlanePanel.js';
import { PacketDissectorPanel } from '../ipv6Lab/ui/packetDissectorPanel.js';
import { TransportLabPanel } from '../ipv6Lab/transport/transportLabPanel.js';
import { SctpLabController } from '../ipv6Lab/sctp/sctpLabController.js';
import { SctpControlsPanel } from '../ipv6Lab/sctp/sctpControlsPanel.js';
import { SctpDetailsPanel } from '../ipv6Lab/sctp/sctpDetailsPanel.js';
import { applyIpv6Calibration } from '../ipv6Lab/calibration/ipv6CalibrationProfile.js';
import { takeRequestedIpv6CalibrationProfile } from '../ipv6Lab/calibration/ipv6CalibrationStore.js';
import { ModeTabs } from '../ui/modeTabs.js';
import { StatusMessage } from '../ui/statusMessage.js';
import { TopologyEditor } from '../editor/topologyEditor.js';
import { attachTopologyNodeHelp } from '../help/topologyNodeHelp.js';
import { describeLabNode } from '../ipv6Lab/help/labElementHelp.js';
import { attachContainerHelpHover } from '../ipv6Lab/help/containerHelpHover.js';
import { tr } from '../i18n/language.js';

const INVALID_TOPOLOGY_MESSAGE = tr('La red tiene errores. Revísalos en el editor de red antes de simular.', 'The network has errors. Check them in the network editor before simulating.');
const FOLLOW_BUTTON_TEXT = tr('Seguir un paquete', 'Follow a packet');
const SIDE_TAB_ELEMENT_IDS = {
  [SIDE_TABS.SIMULATION]: 'simulation',
  [SIDE_TABS.TRAFFIC]: 'traffic',
  [SIDE_TABS.SLICES]: 'slice-plan',
  [SIDE_TABS.SCTP]: 'sctp-side',
  [SIDE_TABS.CONTAINERS]: 'containers',
  [SIDE_TABS.AGENTS]: 'agent-settings',
  [SIDE_TABS.EDITOR]: 'editor'
};
const OBSERVATORY_MODES = Object.values(OBSERVATORY_TABS);

const byId = (elementId) => document.getElementById(elementId);

function captureDemands(definition) {
  return Object.fromEntries(
    definition.nodes.filter((node) => node.type === 'access').map((node) => [node.id, { ...node.demandMbpsByType }])
  );
}

async function initializeIpv6LabPage() {
  const calibrationProfile = takeRequestedIpv6CalibrationProfile();
  // Real traffic calibrates the full network, so it always opens the last level
  let currentLevel = calibrationProfile ? LEVEL_BY_ID[FULL_LEVEL_ID] : readLevelFromUrl();
  let initialTopologyDefinition;
  try {
    initialTopologyDefinition = await fetchIpv6Topology(currentLevel.topologyId);
  } catch (error) {
    byId('topology-view').textContent = tr('No se ha podido cargar la red de ejemplo.', 'The sample network could not be loaded.');
    console.error(error);
    return;
  }

  const topologyDocument = new TopologyDocument(initialTopologyDefinition, IPV6_TOPOLOGY_PROFILE);
  const session = new LabSession();
  session.replaceSettings(createLevelSettings(currentLevel));
  const labStatus = new StatusMessage(byId('lab-status'));
  let currentSideMode = SIDE_TABS.SIMULATION;
  let initialDemandsByAccess = captureDemands(topologyDocument.definition);
  let wasRunningBeforeFreeze = false;
  let wasAdvancingBeforeFreeze = false;
  let legendPlanSignature = null;

  const getNodesById = () => new Map(topologyDocument.definition.nodes.map((node) => [node.id, node]));

  const stage = new LabStage({
    elements: {
      topologyContainer: byId('topology-view'),
      packetCanvas: byId('packet-layer'),
      containerCanvas: byId('container-layer'),
      laneCanvas: byId('lane-layer'),
      agentCanvas: byId('agent-layer'),
      graph: byId('lab-graph'),
      freezeButton: byId('freeze-button'),
      freezeBanner: byId('freeze-banner'),
      packetTooltip: byId('packet-tooltip'),
      packetCard: byId('packet-card'),
      stage: byId('lab-stage'),
      workspace: byId('lab-workspace'),
      fullscreenButton: byId('fullscreen-button'),
      observatoryToggle: byId('observatory-toggle'),
      stageSlot: byId('stage-slot'),
      floatingReturnButton: byId('floating-return-button'),
      floatingCloseButton: byId('floating-close-button'),
      legend: byId('lab-legend'),
      stagePlayButton: byId('stage-play-button'),
      time: byId('lab-time')
    },
    topologyDocument,
    getSnapshot: () => session.latestSnapshot,
    getSettings: () => session.settings,
    onFreezeChange: (isFrozen) => {
      if (isFrozen) {
        wasRunningBeforeFreeze = session.isRunning;
        wasAdvancingBeforeFreeze = session.isAdvancing;
        session.setRunning(false);
      } else if (wasRunningBeforeFreeze && wasAdvancingBeforeFreeze) {
        session.advanceStage();
      } else if (wasRunningBeforeFreeze) {
        session.setRunning(true);
      }
    },
    onShowPacketDetails: (description) => showPacketDetails(description),
    isFloatingAllowed: () => currentSideMode !== SIDE_TABS.EDITOR
  });

  attachTopologyNodeHelp({ topologyView: stage.topologyView, getNode: (nodeId) => topologyDocument.getNode(nodeId), describeNode: describeLabNode });
  attachContainerHelpHover({ stageElement: byId('lab-stage'), containerOverlay: stage.containerOverlay });

  const guidedJourney = new GuidedJourney({
    elements: {
      workspace: byId('lab-workspace'),
      strip: byId('guided-journey'),
      advanceButton: byId('advance-button'),
      launcher: byId('deployment-launcher'),
      impact: byId('journey-impact'),
      routerInside: byId('router-inside'),
      decisions: byId('decision-history'),
      narrator: byId('narrator')
    },
    stage,
    session,
    getDefinition: () => topologyDocument.definition,
    prepareToAdvance: () => {
      if (stage.isFrozen) {
        wasRunningBeforeFreeze = false;
        stage.setFrozen(false);
      }
    }
  });

  const sliceInsight = new SliceInsightController({
    cardsContainer: byId('slice-cards'),
    modeElement: byId('slice-mode'),
    occupancyContainer: byId('resource-occupancy'),
    stage,
    getDefinition: () => topologyDocument.definition,
    canFocus: () => currentSideMode !== SIDE_TABS.EDITOR && currentLevel.features.includes('slice-insight')
  });

  const setDemand = (accessId, trafficTypeId, demandMbps) => {
    const accessNode = topologyDocument.getNode(accessId);
    topologyDocument.updateNode(accessId, { demandMbpsByType: { ...accessNode.demandMbpsByType, [trafficTypeId]: demandMbps } });
    session.setDemand(accessId, trafficTypeId, demandMbps);
  };

  const setLinkState = (linkId, isUp) => {
    trafficPanel.markLinkState(linkId, isUp);
    session.setLinkState(linkId, isUp);
    transportPanel.setFailedLinks(trafficPanel.failedLinkIds);
    sctpController.setFailedLinks(trafficPanel.failedLinkIds);
  };

  const togglePlay = () => {
    if (stage.isFrozen) {
      wasRunningBeforeFreeze = true;
      wasAdvancingBeforeFreeze = false;
      stage.setFrozen(false);
      return;
    }
    if (!session.isRunning && labStatus.isShowingError()) {
      return;
    }
    session.setRunning(!session.isRunning);
  };
  byId('stage-play-button').addEventListener('click', togglePlay);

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
    onPlayToggle: togglePlay,
    onReset: () => restartLab(),
    onSpeedChange: (speed) => {
      session.setSpeed(speed);
      stage.setPlayback({ isRunning: session.isRunning, speed });
      sctpController.setPlayback({ isRunning: session.isRunning, speed });
    },
    onSettingsChange: (changes) => session.updateSettings(changes),
    onScenario: (scenario) => {
      for (const accessNode of topologyDocument.definition.nodes.filter((node) => node.type === 'access')) {
        for (const [trafficTypeId, multiplier] of Object.entries(scenario.multiplierByType)) {
          setDemand(accessNode.id, trafficTypeId, Math.round(initialDemandsByAccess[accessNode.id][trafficTypeId] * multiplier));
        }
      }
      trafficPanel.renderDemandSliders();
      labStatus.show(tr(`Escenario aplicado: ${scenario.label}.`, `Scenario applied: ${scenario.label}.`), 'info');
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
    onSharesChange: (sliceSharePercent) => session.updateSettings({ sliceSharePercent })
  });
  const slicesTab = new SlicesTab({
    elements: {
      planContainer: byId('slice-plan-editor'),
      validationList: byId('slice-plan-validation'),
      applyButton: byId('slice-plan-apply'),
      discardButton: byId('slice-plan-discard'),
      resetButton: byId('slice-plan-reset'),
      statusElement: byId('slice-plan-status'),
      routerSelect: byId('router-config-select'),
      routerOutput: byId('router-config-output'),
      routerNote: byId('router-config-note')
    },
    onApply: (slicePlan, sliceSharePercent) => session.updateSettings({ slicePlan, sliceSharePercent })
  });
  const containersTab = new ContainersTab({
    elements: {
      deploymentForm: byId('deployment-form'),
      deploymentList: byId('deployment-list'),
      manifestText: byId('manifest-text'),
      manifestApplyButton: byId('manifest-apply'),
      manifestReloadButton: byId('manifest-reload'),
      manifestErrors: byId('manifest-errors'),
      manifestStatus: byId('manifest-status'),
      ruleList: byId('rule-list'),
      ruleAddButton: byId('rule-add-button'),
      ruleEvents: byId('rule-events')
    },
    onDeclaredDeploymentsChange: (declaredDeployments) => session.updateSettings({ declaredDeployments }),
    onRulesChange: (orchestrationRules) => session.updateSettings({ orchestrationRules })
  });
  const clusterPanel = new ClusterPanel({
    nodesContainer: byId('cluster-nodes'),
    cloudContainer: byId('cloud-pods'),
    catalogContainer: byId('microservice-catalog'),
    eventsList: byId('cluster-events'),
    deploymentsBody: byId('deployment-table-body')
  });
  const agentTimeline = new AgentTimeline({ listElement: byId('agent-cards'), guardrailsElement: byId('agent-guardrails') });
  const agentConfigurationPanel = new AgentConfigurationPanel({
    rulesContainer: byId('agent-rule-toggles'),
    parametersContainer: byId('agent-parameters'),
    guardrailsElement: byId('agent-settings-guardrails'),
    resetButton: byId('agent-settings-reset'),
    onChange: (agentConfiguration) => session.updateSettings({ agentConfiguration })
  });
  const controlPlanePanel = new ControlPlanePanel({
    summaryElement: byId('plane-summary'),
    controlTableBody: byId('control-protocol-table'),
    userTableBody: byId('user-protocol-table'),
    ladderContainer: byId('signaling-ladder'),
    logList: byId('signaling-log')
  });

  const followButton = byId('follow-packet-button');
  const packetFollower = new PacketFollower({
    packetRenderer: stage.packetRenderer,
    getSnapshot: () => session.latestSnapshot,
    onHopChange: (flowId, fromNodeId, toNodeId) => packetDissector.selectFlowHop(flowId, fromNodeId, toNodeId),
    onFinished: () => {
      followButton.disabled = false;
      followButton.textContent = tr('Seguir otro paquete', 'Follow another packet');
    }
  });
  const packetDissector = new PacketDissectorPanel({
    flowSelect: byId('dissector-flow-select'),
    hopList: byId('dissector-hops'),
    routeSummary: byId('dissector-summary'),
    layersContainer: byId('dissector-layers'),
    chainContainer: byId('dissector-chain'),
    processingContainer: byId('dissector-processing'),
    followButton,
    onFollowRequested: (flowId) => {
      // A frozen view would stop the followed packet too
      if (stage.isFrozen) {
        stage.setFrozen(false);
      }
      if (packetFollower.follow(flowId)) {
        followButton.disabled = true;
        followButton.textContent = tr('Siguiendo el paquete…', 'Following the packet…');
        byId('lab-stage').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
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

  const sctpDetails = new SctpDetailsPanel({
    statesContainer: byId('sctp-states'),
    pathsContainer: byId('sctp-paths'),
    streamsContainer: byId('sctp-streams'),
    outstandingContainer: byId('sctp-outstanding'),
    logList: byId('sctp-log'),
    packetDetailContainer: byId('sctp-packet-detail'),
    eventsList: byId('sctp-events')
  });
  const sctpController = new SctpLabController({
    controlsPanel: new SctpControlsPanel({
      stateBadge: byId('sctp-state-badge'),
      tickText: byId('sctp-tick'),
      openButton: byId('sctp-open-button'),
      streamSelect: byId('sctp-stream-select'),
      sendButton: byId('sctp-send-button'),
      autoTrafficInput: byId('sctp-auto-traffic'),
      loseButton: byId('sctp-lose-button'),
      cutButton: byId('sctp-cut-button')
    }),
    detailsPanel: sctpDetails,
    onTransmissions: (transmissions) => stage.addTransmissions(transmissions),
    onLinkStateChange: setLinkState
  });

  const observatoryTabs = new ModeTabs({
    tabButtonsByMode: Object.fromEntries(OBSERVATORY_MODES.map((mode) => [mode, byId(`${mode}-tab`)])),
    panelsByMode: Object.fromEntries(OBSERVATORY_MODES.map((mode) => [mode, byId(`${mode}-panel`)])),
    onModeRequested: (mode) => showObservatory(mode)
  });
  function showObservatory(mode) {
    observatoryTabs.show(mode);
    transportPanel.setActive(mode === OBSERVATORY_TABS.TRANSPORT);
  }

  function showPacketDetails(description) {
    const targetMode = description.sctpPacketId ? OBSERVATORY_TABS.SCTP : OBSERVATORY_TABS.PACKET;
    if (description.sctpPacketId) {
      sctpDetails.selectPacket(description.sctpPacketId);
    } else {
      packetDissector.selectFlowHop(description.flowId, description.hop.fromNodeId, description.hop.toNodeId);
    }
    showObservatory(targetMode);
    stage.immersiveView.setObservatoryOpen(true);
    byId(`${targetMode}-panel`).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const showSettingsEverywhere = (settings) => {
    labControls.showSettings(settings);
    sliceDashboard.showSettings(settings);
    trafficPanel.setSlicePlan(settings.slicePlan);
    controlPlanePanel.setSlicePlan(settings.slicePlan);
    slicesTab.showSettings(settings);
    containersTab.showSettings(settings);
    agentConfigurationPanel.showConfiguration(settings.agentConfiguration);
    const planSignature = JSON.stringify(settings.slicePlan);
    if (planSignature !== legendPlanSignature) {
      legendPlanSignature = planSignature;
      stage.renderLegend();
    }
  };

  session.on('settings', showSettingsEverywhere);
  session.on('running', (isRunning) => {
    labControls.setRunning(isRunning);
    stage.setPlayback({ isRunning, speed: session.speed });
    sctpController.setPlayback({ isRunning, speed: session.speed });
  });
  session.on('tick', (tick) => {
    stage.addTransmissions(tick.transmissions);
    stage.setTime(`${tick.currentTime.toFixed(1)} s`);
  });
  session.on('snapshot', (snapshot) => {
    const nodesById = getNodesById();
    stage.applySnapshot(snapshot);
    sliceInsight.update(snapshot);
    sliceDashboard.update(snapshot, nodesById);
    trafficPanel.showAccessSnapshots(snapshot.accesses);
    clusterPanel.update(snapshot.cluster);
    containersTab.updateSnapshot(snapshot);
    agentTimeline.update(snapshot.agents, session.settings.zeroTouchEnabled);
    controlPlanePanel.update(snapshot.control);
    packetDissector.update(snapshot, nodesById);
    transportPanel.updateNetwork(snapshot.links);
  });

  // Returns false when the network cannot be simulated
  const restartLab = () => {
    const definition = topologyDocument.definition;
    packetFollower.stop();
    followButton.disabled = false;
    followButton.textContent = FOLLOW_BUTTON_TEXT;
    stage.reset();
    guidedJourney.reset();
    sliceInsight.reset();
    sliceDashboard.clear();
    trafficPanel.resetLinkFailures();
    trafficPanel.setDefinition(definition);
    transportPanel.setFailedLinks([]);
    transportPanel.setDefinition(definition);
    sctpController.setDefinition(definition);
    slicesTab.setDefinition(definition);
    containersTab.setDefinition(definition);
    if (!validateIpv6Topology(definition, { requiresCloud: requiresCloud(session.settings) }).isValid()) {
      session.setRunning(false);
      labStatus.show(INVALID_TOPOLOGY_MESSAGE);
      return false;
    }
    if (labStatus.isShowingError()) {
      labStatus.hide();
    }
    session.configure(topologyDocument.toDefinition(), session.settings);
    return true;
  };

  const enterEditor = () => {
    currentSideMode = SIDE_TABS.EDITOR;
    stage.setFrozen(false);
    session.setRunning(false);
    session.setIgnoringTicks(true);
    packetFollower.stop();
    stage.highlightElement(null);
    stage.packetRenderer.clear();
    stage.topologyView.resetLinkLoads();
    topologyEditor.setEnabled(true);
    guidedJourney.setEnabled(false);
  };

  // The editor can only be left with a valid network, which then replaces the simulated one
  const leaveEditor = (targetMode) => {
    if (!topologyEditor.revalidate().isValid()) {
      return false;
    }
    currentSideMode = targetMode;
    topologyEditor.setEnabled(false);
    guidedJourney.setEnabled(true);
    session.setIgnoringTicks(false);
    stage.topologyView.fitToContainer();
    initialDemandsByAccess = captureDemands(topologyDocument.definition);
    restartLab();
    return true;
  };

  const sideTabButtonsByMode = Object.fromEntries(Object.entries(SIDE_TAB_ELEMENT_IDS).map(([mode, elementId]) => [mode, byId(`${elementId}-tab`)]));
  const sideTabs = new ModeTabs({
    tabButtonsByMode: sideTabButtonsByMode,
    panelsByMode: Object.fromEntries(Object.entries(SIDE_TAB_ELEMENT_IDS).map(([mode, elementId]) => [mode, byId(`${elementId}-panel`)])),
    onModeRequested: (mode) => {
      if (mode === currentSideMode) {
        return;
      }
      if (mode === SIDE_TABS.EDITOR) {
        enterEditor();
      } else if (currentSideMode === SIDE_TABS.EDITOR) {
        if (!leaveEditor(mode)) {
          return;
        }
      } else {
        currentSideMode = mode;
      }
      sideTabs.show(mode);
    }
  });

  const topologyEditor = new TopologyEditor({
    topologyDocument,
    topologyView: stage.topologyView,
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
    getSimulationSettings: () => session.settings,
    onSimulationSettingsImported: (simulation) => session.replaceSettings(mergeImportedSettings(currentLevel, simulation)),
    onApply: () => {
      if (leaveEditor(SIDE_TABS.SIMULATION)) {
        sideTabs.show(SIDE_TABS.SIMULATION);
      }
    }
  });

  // Tabs, controls, legend and lesson of a level; the network and settings are loaded separately
  const applyLevelLayout = (level) => {
    levelNavigator.show(level);
    applyLevelVisibility(level, {
      sideTabButtonsByMode,
      observatoryTabButtonsByMode: observatoryTabs.tabButtonsByMode,
      root: document.querySelector('.lab-page')
    });
    labControls.setAvailableOptions(level.options);
    stage.configureForLevel(level);
    guidedJourney.configureForLevel(level);
    legendPlanSignature = JSON.stringify(session.settings.slicePlan);
    currentSideMode = level.sideTabs[0];
    sideTabs.show(currentSideMode);
    showObservatory(level.observatoryTabs[0]);
    sctpController.setActive(level.sideTabs.includes(SIDE_TABS.SCTP));
    topologyEditor.initializePresets(level.topologyId);
  };

  const loadLevel = async (level) => {
    if (level.id === currentLevel.id) {
      return;
    }
    let definition;
    try {
      definition = await fetchIpv6Topology(level.topologyId);
    } catch (error) {
      labStatus.show(tr('No se ha podido cargar la red de este nivel.', 'The network for this level could not be loaded.'));
      console.error(error);
      return;
    }
    session.setRunning(false);
    if (currentSideMode === SIDE_TABS.EDITOR) {
      topologyEditor.setEnabled(false);
      guidedJourney.setEnabled(true);
      session.setIgnoringTicks(false);
    }
    currentLevel = level;
    writeLevelToUrl(level);
    session.replaceSettings(createLevelSettings(level));
    topologyDocument.load(definition);
    stage.topologyView.fitToContainer();
    initialDemandsByAccess = captureDemands(topologyDocument.definition);
    labStatus.hide();
    applyLevelLayout(level);
    restartLab();
  };

  const levelNavigator = new LevelNavigator({
    stepperElement: byId('level-stepper'),
    lessonElement: byId('level-lesson'),
    onLevelRequested: (levelId) => loadLevel(LEVEL_BY_ID[levelId])
  });

  session.setSpeed(labControls.getSpeed());
  stage.setPlayback({ isRunning: false, speed: labControls.getSpeed() });
  sctpController.setPlayback({ isRunning: false, speed: labControls.getSpeed() });
  writeLevelToUrl(currentLevel);
  applyLevelLayout(currentLevel);
  showSettingsEverywhere(session.settings);

  if (calibrationProfile) {
    applyIpv6Calibration(topologyDocument, calibrationProfile);
    initialDemandsByAccess = captureDemands(topologyDocument.definition);
  }
  if (restartLab() && calibrationProfile) {
    labStatus.show(tr(`Tráfico calibrado con datos reales: ${calibrationProfile.sourceDescription}.`, `Traffic calibrated with real data: ${calibrationProfile.sourceDescription}.`), 'info');
  }
}

initializeIpv6LabPage();
