import { createTopologyRepository } from '../topology/topologyRepository.js';
import { BlockchainClient } from '../blockchain/engine/blockchainClient.js';
import { BlockchainStage } from '../blockchain/page/blockchainStage.js';
import { BLOCKCHAIN_LEVELS, BLOCKCHAIN_LEVEL_BY_ID, BLOCKCHAIN_TOPOLOGY_NAME } from '../blockchain/levels/blockchainLevels.js';
import { readBlockchainLevelFromUrl, writeBlockchainLevelToUrl } from '../blockchain/page/blockchainLevelUrl.js';
import { LevelNavigator } from '../ipv6Lab/page/levelNavigator.js';
import { ChordRingView } from '../blockchain/ui/chordRingView.js';
import { PeerDetailPanel } from '../blockchain/ui/peerDetailPanel.js';
import { PeersPanel } from '../blockchain/ui/peersPanel.js';
import { LookupPanel } from '../blockchain/ui/lookupPanel.js';
import { MessageInspector } from '../blockchain/ui/messageInspector.js';
import { RingMetricsPanel } from '../blockchain/ui/ringMetricsPanel.js';
import { TabGroup } from '../blockchain/ui/tabGroup.js';
import { CATEGORY_LABELS, CATEGORY_COLORS } from '../blockchain/network/messageCatalog.js';
import { formatSimulatedTime } from '../blockchain/ui/blockchainFormat.js';
import { StatusMessage } from '../ui/statusMessage.js';
import { tr } from '../i18n/language.js';

const BLOCKCHAIN_TOPOLOGIES = createTopologyRepository('/api/blockchain-topologies');

function byId(elementId) {
  return document.getElementById(elementId);
}

function renderCategoryLegend(containerElement) {
  containerElement.replaceChildren(...Object.entries(CATEGORY_LABELS).map(([category, label]) => {
    const item = document.createElement('li');
    const swatch = document.createElement('span');
    swatch.className = 'legend-swatch';
    swatch.style.background = CATEGORY_COLORS[category];
    item.append(swatch, label);
    return item;
  }));
}

async function initializeBlockchainPage() {
  const status = new StatusMessage(byId('blockchain-status'));
  let topologyDefinition;
  try {
    topologyDefinition = await BLOCKCHAIN_TOPOLOGIES.fetchTopology(BLOCKCHAIN_TOPOLOGY_NAME);
  } catch (error) {
    status.show(tr('No se ha podido cargar la red P2P de ejemplo.', 'The sample P2P network could not be loaded.'));
    return;
  }

  const session = { level: null, snapshot: null, selectedPeerId: null, isRunning: false, speed: 1 };
  const addressOf = (peerId) => topologyDefinition.nodes.find((node) => node.id === peerId)?.address || peerId;
  const playButtons = [byId('play-pause-button'), byId('stage-play-button')];

  const client = new BlockchainClient({
    onTick: (message) => handleTick(message),
    onMessageDetail: (message) => messageInspector.showDetail(message.entry, addressOf)
  });
  const stage = new BlockchainStage({
    graphElement: byId('topology-view'),
    canvasElement: byId('packet-layer'),
    topologyDefinition,
    onNodeSelected: (peerId) => selectPeer(peerId)
  });
  const ringView = new ChordRingView({ containerElement: byId('chord-ring'), onPeerSelected: (peerId) => selectPeer(peerId) });
  const peerDetail = new PeerDetailPanel(byId('peer-detail'));
  const peersPanel = new PeersPanel({
    listElement: byId('peer-list'),
    churnRateInput: byId('churn-rate'),
    churnRateOutput: byId('churn-rate-output'),
    churnFailureInput: byId('churn-failures'),
    onCommand: (command) => client.sendCommand(command),
    onPeerSelected: (peerId) => selectPeer(peerId)
  });
  const lookupPanel = new LookupPanel({
    originSelect: byId('lookup-origin'),
    keyInput: byId('lookup-key'),
    button: byId('lookup-button'),
    resultsElement: byId('lookup-results'),
    onLookup: (peerId, keyText) => {
      client.sendCommand({ action: 'lookup', peerId, keyText });
      observatoryTabs.select('ring');
    }
  });
  const messageInspector = new MessageInspector({
    filtersElement: byId('message-filters'),
    listElement: byId('message-list'),
    detailElement: byId('message-detail'),
    onInspect: (messageId) => client.inspectMessage(messageId)
  });
  const metricsPanel = new RingMetricsPanel({ tilesElement: byId('ring-metric-tiles'), trafficElement: byId('overlay-traffic'), eventsElement: byId('ring-events') });
  const sideTabs = new TabGroup({
    tabButtonsById: { simulation: byId('simulation-tab'), peers: byId('peers-tab') },
    panelsById: { simulation: byId('simulation-panel'), peers: byId('peers-panel') }
  });
  const observatoryTabs = new TabGroup({
    tabButtonsById: { ring: byId('ring-tab'), peer: byId('peer-tab'), messages: byId('messages-tab'), metrics: byId('metrics-tab') },
    panelsById: { ring: byId('ring-observatory-panel'), peer: byId('peer-observatory-panel'), messages: byId('messages-observatory-panel'), metrics: byId('metrics-observatory-panel') },
    onSelected: () => renderSnapshot()
  });
  const levelNavigator = new LevelNavigator({
    stepperElement: byId('level-stepper'),
    lessonElement: byId('level-lesson'),
    levels: BLOCKCHAIN_LEVELS,
    onLevelRequested: (levelId) => loadLevel(BLOCKCHAIN_LEVEL_BY_ID[levelId])
  });
  renderCategoryLegend(byId('blockchain-legend'));

  function setRunning(isRunning) {
    session.isRunning = isRunning;
    for (const button of playButtons) {
      button.textContent = isRunning ? tr('Pausar', 'Pause') : tr('Iniciar', 'Start');
    }
    if (isRunning) client.start(); else client.pause();
  }

  function selectPeer(peerId) {
    session.selectedPeerId = peerId;
    renderSnapshot();
    if (observatoryTabs.selectedTabId !== 'peer') {
      observatoryTabs.select('peer');
    }
  }

  function applyLevelFeatures(level) {
    for (const element of document.querySelectorAll('[data-blockchain-feature]')) {
      element.hidden = !level.features.includes(element.dataset.blockchainFeature);
    }
    sideTabs.setAvailable(level.sideTabs);
    observatoryTabs.setAvailable(level.observatoryTabs.map((tabId) => (tabId === 'ring' ? 'ring' : tabId)));
  }

  function loadLevel(level) {
    session.level = level;
    session.snapshot = null;
    session.selectedPeerId = level.settings.initialPeerIds[0];
    setRunning(false);
    stage.clear();
    levelNavigator.show(level);
    writeBlockchainLevelToUrl(level);
    applyLevelFeatures(level);
    peersPanel.resetChurnControls();
    client.configure(topologyDefinition, structuredClone(level.settings));
  }

  function handleTick(message) {
    byId('blockchain-time').textContent = formatSimulatedTime(message.currentTime);
    stage.addTransmissions(message.transmissions);
    if (message.snapshot) {
      session.snapshot = message.snapshot;
      renderSnapshot();
    }
  }

  function renderSnapshot() {
    const snapshot = session.snapshot;
    if (!snapshot) {
      return;
    }
    const selectedPeer = snapshot.peers.find((peer) => peer.peerId === session.selectedPeerId);
    if (!selectedPeer || !selectedPeer.isOnline) {
      session.selectedPeerId = snapshot.peers.find((peer) => peer.isOnline)?.peerId ?? null;
    }
    const latestLookup = snapshot.lookups[snapshot.lookups.length - 1] || null;
    stage.render(snapshot, { selectedPeerId: session.selectedPeerId });
    ringView.render({ peers: snapshot.peers, selectedPeerId: session.selectedPeerId, lookup: latestLookup });
    peersPanel.render(snapshot, { allowMembership: session.level.features.includes('membership') });
    lookupPanel.renderOrigins(snapshot);
    switch (observatoryTabs.selectedTabId) {
      case 'ring': lookupPanel.render(snapshot); break;
      case 'peer': peerDetail.render(snapshot, session.selectedPeerId, { idFromPrefixOnly: session.level.settings.idFromPrefixOnly }); break;
      case 'messages': messageInspector.render(snapshot); break;
      case 'metrics': metricsPanel.render(snapshot); break;
      default: break;
    }
  }

  for (const button of playButtons) {
    button.addEventListener('click', () => setRunning(!session.isRunning));
  }
  byId('reset-button').addEventListener('click', () => loadLevel(session.level));
  byId('speed-select').addEventListener('change', (event) => {
    session.speed = Number(event.target.value);
    client.setSpeed(session.speed);
    stage.setSpeed(session.speed);
  });
  byId('show-maintenance').addEventListener('change', (event) => client.setView({ showMaintenance: event.target.checked }));

  loadLevel(readBlockchainLevelFromUrl());
}

initializeBlockchainPage();
