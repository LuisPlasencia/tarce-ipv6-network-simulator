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
import { LedgerMetricsPanel } from '../blockchain/ui/ledgerMetricsPanel.js';
import { WalletPanel } from '../blockchain/ui/walletPanel.js';
import { MiningPanel } from '../blockchain/ui/miningPanel.js';
import { MempoolView } from '../blockchain/ui/mempoolView.js';
import { ChainView } from '../blockchain/ui/chainView.js';
import { BlockDetailPanel } from '../blockchain/ui/blockDetailPanel.js';
import { MiningView } from '../blockchain/ui/miningView.js';
import { ForksView } from '../blockchain/ui/forksView.js';
import { AttackPanel } from '../blockchain/ui/attackPanel.js';
import { AttackView } from '../blockchain/ui/attackView.js';
import { TabGroup } from '../blockchain/ui/tabGroup.js';
import { BlockchainStageControls } from '../blockchain/page/stageControls.js';
import { NarratorView } from '../blockchain/ui/narratorView.js';
import { BlockBuilderView } from '../blockchain/ui/blockBuilderView.js';
import { ChallengePanel } from '../blockchain/ui/challengePanel.js';
import { BLOCKCHAIN_CHALLENGES } from '../blockchain/levels/blockchainChallenges.js';
import { MinerPalette } from '../blockchain/ui/minerPalette.js';
import { ChainLaneView } from '../blockchain/ui/chainLaneView.js';
import { EarningsBoardView } from '../blockchain/ui/earningsBoardView.js';
import { PaymentJourneyView } from '../blockchain/ui/paymentJourneyView.js';
import { MiningRaceView } from '../blockchain/ui/miningRaceView.js';
import { BlockFlight } from '../blockchain/page/blockFlight.js';
import { PaymentWalletsView } from '../blockchain/ui/paymentWalletsView.js';
import { stageLabel } from '../blockchain/ui/paymentStageLabels.js';
import { MessageFilterBar } from '../blockchain/page/messageFilterBar.js';
import { FILTER_MODES } from '../blockchain/engine/messageFilter.js';
import { describeNodeRoles } from '../blockchain/page/nodeRoles.js';
import { LedgerActivityTracker } from '../blockchain/page/ledgerActivityTracker.js';
import { MoneyFlightLayer } from '../blockchain/page/moneyFlightLayer.js';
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

  const session = { level: null, snapshot: null, selectedPeerId: null, isRunning: false, isAdvancing: false, speed: 1, settingsOverride: {} };
  const addressOf = (peerId) => topologyDefinition.nodes.find((node) => node.id === peerId)?.address || peerId;
  const playButtons = [byId('play-pause-button'), byId('stage-play-button')];

  const client = new BlockchainClient({
    onTick: (message) => handleTick(message),
    onMessageDetail: (message) => messageInspector.showDetail(message.entry, addressOf),
    onInspection: (message) => {
      if (message.kind === 'block') blockDetail.render(message.result, session.snapshot?.ledger?.coin);
    }
  });
  const stage = new BlockchainStage({
    graphElement: byId('topology-view'),
    canvasElement: byId('packet-layer'),
    topologyDefinition,
    onNodeSelected: (peerId) => selectPeer(peerId)
  });
  const blockBuilder = new BlockBuilderView(byId('block-builder'));
  const challengePanel = new ChallengePanel(byId('level-challenges'));
  const minerPalette = new MinerPalette();
  const chainLane = new ChainLaneView(byId('chain-lane'), { minerPalette, onBlockSelected: (hash) => openBlock(hash) });
  const miningRace = new MiningRaceView(byId('mining-race'), { minerPalette });
  const blockFlight = new BlockFlight({
    stageElement: byId('blockchain-stage'),
    topologyView: stage.view,
    graphElement: byId('blockchain-graph'),
    findChainCard: (hash) => chainLane.cardOf(hash)
  });
  const earningsBoard = new EarningsBoardView(byId('earnings-board'), { minerPalette });
  const paymentJourney = new PaymentJourneyView(byId('payment-journey'));
  const paymentWallets = new PaymentWalletsView(byId('payment-wallets'));
  const narrator = new NarratorView(byId('narrator'), {
    onStageChosen: (paymentStage) => paymentJourney.focusStage(paymentStage),
    onStageTold: (paymentStage) => paymentJourney.pulseStage(paymentStage)
  });
  const filterBar = new MessageFilterBar({
    buttons: [...document.querySelectorAll('[data-message-filter]')],
    nodeSelect: byId('filter-node'),
    terminalIds: topologyDefinition.nodes.filter((node) => node.type === 'terminal').map((node) => node.id),
    onChange: (filter) => {
      byId('blockchain-stage').classList.toggle('is-node-filtered', filter.mode === FILTER_MODES.NODE);
      client.setFilter(filter);
      renderSnapshot();
    }
  });
  const ledgerActivity = new LedgerActivityTracker();
  const moneyFlights = new MoneyFlightLayer(byId('money-layer'), stage.view);
  const recordAction = (action) => challengePanel.recordAction(action, session.snapshot);
  let wasRunningBeforeFreeze = false;
  let wasAdvancingBeforeFreeze = false;
  const stageControls = new BlockchainStageControls({
    elements: {
      workspace: byId('blockchain-workspace'),
      stageSlot: byId('stage-slot'),
      stage: byId('blockchain-stage'),
      graph: byId('blockchain-graph'),
      viewButtons: [...document.querySelectorAll('[data-stage-view]')],
      freezeButton: byId('freeze-button'),
      freezeBanner: byId('freeze-banner'),
      packetTooltip: byId('packet-tooltip'),
      packetCard: byId('packet-card'),
      fullscreenButton: byId('fullscreen-button'),
      observatoryToggle: byId('observatory-toggle'),
      floatingReturnButton: byId('floating-return-button'),
      floatingCloseButton: byId('floating-close-button')
    },
    packetRenderer: stage.renderer,
    onFreezeChange: (isFrozen) => {
      if (isFrozen) {
        wasRunningBeforeFreeze = session.isRunning;
        wasAdvancingBeforeFreeze = session.isAdvancing;
        setRunning(false);
      } else if (wasRunningBeforeFreeze && wasAdvancingBeforeFreeze) {
        startAdvancing();
      } else if (wasRunningBeforeFreeze) {
        setRunning(true);
      }
    },
    onShowMessage: (messageId) => {
      observatoryTabs.select('messages');
      client.inspectMessage(messageId);
      byId('messages-observatory-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    onInspect: () => recordAction('freeze-inspect')
  });
  const ringView = new ChordRingView({ containerElement: byId('chord-ring'), onPeerSelected: (peerId) => selectPeer(peerId) });
  const peerDetail = new PeerDetailPanel(byId('peer-detail'));
  const peersPanel = new PeersPanel({
    listElement: byId('peer-list'),
    churnRateInput: byId('churn-rate'),
    churnRateOutput: byId('churn-rate-output'),
    churnFailureInput: byId('churn-failures'),
    onCommand: (command) => {
      recordAction(command.action === 'churn' ? (command.churn?.eventsPerMinute > 0 ? 'churn' : 'churn-off') : command.action);
      client.sendCommand(command);
    },
    onPeerSelected: (peerId) => selectPeer(peerId)
  });
  const lookupPanel = new LookupPanel({
    originSelect: byId('lookup-origin'),
    keyInput: byId('lookup-key'),
    button: byId('lookup-button'),
    resultsElement: byId('lookup-results'),
    onLookup: (peerId, keyText) => {
      recordAction('lookup');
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
  const ledgerMetricsPanel = new LedgerMetricsPanel(byId('ledger-metric-tiles'));
  const sendCommand = (command) => {
    if (command.action === 'set-hashrate') recordAction('hashrate');
    client.sendCommand(command);
  };
  const walletPanel = new WalletPanel({
    fromSelect: byId('wallet-from'),
    toSelect: byId('wallet-to'),
    amountInput: byId('wallet-amount'),
    feeInput: byId('wallet-fee'),
    tamperInput: byId('wallet-tamper'),
    sendButton: byId('wallet-send'),
    doubleSpendButton: byId('wallet-double-spend'),
    balanceElement: byId('wallet-balance'),
    signatureElement: byId('wallet-signature'),
    rateInput: byId('transaction-rate'),
    rateOutput: byId('transaction-rate-output'),
    modeSelect: byId('broadcast-mode'),
    onCommand: (command) => {
      sendCommand(command);
      if (command.action === 'send-transaction' || command.action === 'double-spend') observatoryTabs.select('mempool');
    }
  });
  const miningPanel = new MiningPanel({ tableElement: byId('miners-table'), summaryElement: byId('mining-summary'), onCommand: sendCommand });
  const mempoolView = new MempoolView({
    headingElement: byId('mempool-heading'),
    accountsElement: byId('accounts-table'),
    mempoolElement: byId('mempool-table'),
    conflictsElement: byId('conflicts-list'),
    propagationElement: byId('transaction-propagation')
  });
  const blockDetail = new BlockDetailPanel(byId('block-detail'), { onProofShown: () => recordAction('merkle-proof') });
  const chainView = new ChainView({ summaryElement: byId('chain-summary'), treeElement: byId('chain-tree'), onBlockSelected: (hash) => client.inspect('block', hash) });
  const miningView = new MiningView({ observedElement: byId('observed-miner'), tilesElement: byId('mining-tiles'), recentBlocksElement: byId('recent-blocks') });
  const forksView = new ForksView({ tilesElement: byId('fork-tiles'), histogramElement: byId('interval-histogram') });
  const attackPanel = new AttackPanel({
    shareInput: byId('attacker-share'),
    shareOutput: byId('attacker-share-output'),
    confirmationsSelect: byId('attack-confirmations'),
    doubleSpendButton: byId('launch-double-spend'),
    selfishInput: byId('selfish-mining'),
    victimSelect: byId('eclipse-victim'),
    eclipseButton: byId('launch-eclipse'),
    mitigationInput: byId('id-from-prefix'),
    onCommand: (command) => {
      sendCommand(command);
      if (command.action !== 'set-attacker-share') observatoryTabs.select('attack-view');
    },
    onMitigationChange: (isEnabled) => loadLevel(session.level, { idFromPrefixOnly: isEnabled })
  });
  const attackView = new AttackView({
    hashrateElement: byId('attack-hashrate'),
    doubleSpendElement: byId('attack-double-spend'),
    selfishElement: byId('attack-selfish'),
    eclipseElement: byId('attack-eclipse')
  });
  const sideTabs = new TabGroup({
    tabButtonsById: { simulation: byId('simulation-tab'), wallet: byId('wallet-tab'), mining: byId('mining-tab'), attacks: byId('attacks-tab'), peers: byId('peers-tab') },
    panelsById: { simulation: byId('simulation-panel'), wallet: byId('wallet-panel'), mining: byId('mining-panel'), attacks: byId('attacks-panel'), peers: byId('peers-panel') }
  });
  const observatoryTabs = new TabGroup({
    tabButtonsById: {
      ring: byId('ring-tab'), peer: byId('peer-tab'), mempool: byId('mempool-tab'), chain: byId('chain-tab'),
      'mining-view': byId('mining-view-tab'), forks: byId('forks-tab'), 'attack-view': byId('attack-view-tab'), messages: byId('messages-tab'), metrics: byId('metrics-tab')
    },
    panelsById: {
      ring: byId('ring-observatory-panel'), peer: byId('peer-observatory-panel'), mempool: byId('mempool-observatory-panel'), chain: byId('chain-observatory-panel'),
      'mining-view': byId('mining-observatory-panel'), forks: byId('forks-observatory-panel'), 'attack-view': byId('attack-observatory-panel'),
      messages: byId('messages-observatory-panel'), metrics: byId('metrics-observatory-panel')
    },
    onSelected: () => renderSnapshot()
  });
  const levelNavigator = new LevelNavigator({
    stepperElement: byId('level-stepper'),
    lessonElement: byId('level-lesson'),
    levels: BLOCKCHAIN_LEVELS,
    onLevelRequested: (levelId) => loadLevel(BLOCKCHAIN_LEVEL_BY_ID[levelId])
  });
  renderCategoryLegend(byId('blockchain-legend'));

  function showRunning(isRunning, isAdvancing = false) {
    session.isRunning = isRunning;
    session.isAdvancing = isAdvancing;
    for (const button of playButtons) {
      button.textContent = isRunning ? tr('Pausar', 'Pause') : tr('Iniciar', 'Start');
    }
    stage.setPaymentEmphasis(isAdvancing && filterBar.mode === FILTER_MODES.ALL);
  }

  function setRunning(isRunning) {
    showRunning(isRunning);
    if (isRunning) client.start(); else client.pause();
  }

  function startAdvancing() {
    showRunning(true, true);
    paymentJourney.followActiveStage();
    client.advanceStage();
  }

  function pauseUnfrozen() {
    if (stageControls.isFrozen) {
      wasRunningBeforeFreeze = false;
      stageControls.setFrozen(false);
    }
    setRunning(false);
  }

  // One button for the whole journey: it sends a payment, takes it stage by stage and, at the end, offers another
  function advancePayment() {
    pauseUnfrozen();
    if (session.snapshot?.followedPayment?.nextStage) {
      startAdvancing();
    } else {
      byId('wallet-send').click();
    }
  }

  function finishAdvancing({ reachedStage, isStalled }) {
    showRunning(false);
    if (isStalled) {
      narrator.tellNote(tr('Nada mueve ya este pago: no hay ningún minero activo.', 'Nothing moves this payment any more: no miner is active.'));
      return;
    }
    paymentJourney.focusStage(reachedStage);
    narrator.tellNote(tr(`Etapa completada: ${stageLabel(reachedStage)}.`, `Stage completed: ${stageLabel(reachedStage)}.`), reachedStage);
  }

  function describeAdvanceButton(followedPayment) {
    if (!followedPayment?.toldStage) return tr('Enviar un pago', 'Send a payment');
    return followedPayment.nextStage ? tr('Siguiente etapa', 'Next stage') : tr('Enviar otro pago', 'Send another payment');
  }

  // With the ledger the chosen peer is also whose accounts, mempool and chain are shown, so the tab stays
  function selectPeer(peerId) {
    session.selectedPeerId = peerId;
    filterBar.suggestNode(peerId);
    client.sendCommand({ action: 'focus', peerId });
    renderSnapshot();
    const ledgerTabs = ['mempool', 'chain', 'mining-view', 'forks', 'attack-view'];
    if (observatoryTabs.selectedTabId !== 'peer' && !ledgerTabs.includes(observatoryTabs.selectedTabId)) {
      observatoryTabs.select('peer');
    }
  }

  function openBlock(hash) {
    observatoryTabs.select('chain');
    client.inspect('block', hash);
    byId('chain-observatory-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function hasLedgerView() {
    return session.level.features.includes('ledger-view');
  }

  function applyLevelFeatures(level) {
    for (const element of document.querySelectorAll('[data-blockchain-feature]')) {
      element.hidden = !level.features.includes(element.dataset.blockchainFeature);
    }
    sideTabs.setAvailable(level.sideTabs);
    sideTabs.select(level.sideTabs[0]);
    observatoryTabs.setAvailable(level.observatoryTabs);
    observatoryTabs.select(level.observatoryTabs[0]);
  }

  // settingsOverride survives a reset of the same level (the eclipse mitigation), not a change of level
  function loadLevel(level, settingsOverride = null) {
    session.settingsOverride = settingsOverride ?? (session.level === level ? session.settingsOverride : {});
    session.level = level;
    session.snapshot = null;
    session.selectedPeerId = level.settings.initialPeerIds[0];
    stageControls.setFrozen(false);
    // From the ledger levels on, the graph is where blocks, roles and balances show, so it gets the whole stage
    stageControls.viewSwitch.setView(level.features.includes('ledger-view') ? 'graph' : 'both');
    setRunning(false);
    stage.clear();
    narrator.reset();
    blockBuilder.reset();
    minerPalette.reset();
    chainLane.reset();
    miningRace.reset();
    earningsBoard.reset();
    paymentJourney.reset();
    paymentWallets.reset();
    if (!level.features.includes('ledger-view')) filterBar.leavePaymentMode();
    filterBar.suggestNode(session.selectedPeerId);
    ledgerActivity.reset();
    moneyFlights.clear();
    challengePanel.reset(BLOCKCHAIN_CHALLENGES[level.id]);
    levelNavigator.show(level);
    writeBlockchainLevelToUrl(level);
    applyLevelFeatures(level);
    peersPanel.resetChurnControls();
    const settings = { ...structuredClone(level.settings), ...session.settingsOverride };
    walletPanel.reset(settings.ledger || {});
    miningPanel.reset();
    attackPanel.reset(settings.ledger?.attack, settings);
    byId('latency-scale').value = String(settings.latencyScale || 1);
    blockDetail.clear();
    client.configure(topologyDefinition, settings);
    client.sendCommand({ action: 'focus', peerId: session.selectedPeerId });
  }

  function handleTick(message) {
    byId('blockchain-time').textContent = formatSimulatedTime(message.currentTime);
    stage.setSpeed(message.playbackSpeed);
    stage.addTransmissions(message.transmissions);
    narrator.tell(message.narration);
    if (message.isStep && message.isStepEmpty) {
      narrator.tellNote(tr('No ha pasado nada de lo que muestra el filtro. Prueba con «Todos» o vuelve a pulsar «Paso».', 'Nothing that the filter shows has happened. Try “All” or press “Step” again.'));
    }
    if (message.snapshot) {
      session.snapshot = message.snapshot;
      challengePanel.update(message.snapshot);
      renderSnapshot();
      if (message.snapshot.ledger && hasLedgerView()) showLedgerActivity(message.snapshot.ledger);
    }
    if (message.stageOutcome) finishAdvancing(message.stageOutcome);
  }

  function showLedgerActivity(ledger) {
    const activity = ledgerActivity.update(ledger);
    stage.showActivity(activity);
    moneyFlights.show(activity.balanceChanges, ledger.coin);
    for (const block of activity.chainedBlocks) blockFlight.launch(block, minerPalette.colorOf(block.minerPeerId));
  }

  function step() {
    pauseUnfrozen();
    if (filterBar.mode === FILTER_MODES.PAYMENT && !session.snapshot?.ledger?.paymentJourney) {
      narrator.tellNote(tr('El filtro es «Mi pago» y aún no has enviado ninguno: pulsa «Enviar un pago».', 'The filter is “My payment” and you have not sent one yet: press “Send a payment”.'));
      return;
    }
    recordAction('step');
    paymentJourney.followActiveStage();
    client.step();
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
    const ledger = snapshot.ledger;
    const minerPeerIds = new Set(ledger ? ledger.mining.miners.filter((miner) => miner.isActive).map((miner) => miner.peerId) : []);
    const attack = ledger?.attack;
    const attackerPeerIds = new Set(attack ? [attack.attackerPeerId, ...(attack.eclipse?.sybils || []).filter((sybil) => sybil.hasJoined).map((sybil) => sybil.peerId)] : []);
    if (ledger && ledger.focus?.peerId !== session.selectedPeerId && session.selectedPeerId) {
      client.sendCommand({ action: 'focus', peerId: session.selectedPeerId });
    }
    const showsLedger = Boolean(ledger) && hasLedgerView();
    if (showsLedger) minerPalette.update(ledger);
    stage.render(snapshot, {
      selectedPeerId: filterBar.nodeId ?? session.selectedPeerId,
      minerPeerIds,
      attackerPeerIds,
      roleByTerminalId: showsLedger ? describeNodeRoles(snapshot) : new Map(),
      minerPalette
    });
    if (showsLedger) {
      chainLane.render(snapshot);
      paymentJourney.render(snapshot, { isRunning: session.isRunning });
      paymentWallets.render(snapshot);
      byId('advance-button').textContent = describeAdvanceButton(snapshot.followedPayment);
      byId('earnings-board').hidden = !ledger.hasMining;
      byId('mining-race').hidden = !ledger.hasMining;
      if (ledger.hasMining) {
        earningsBoard.render(snapshot);
        miningRace.render(snapshot);
      }
    }
    ringView.render({ peers: snapshot.peers, selectedPeerId: session.selectedPeerId, lookup: latestLookup, minerPeerIds, attackerPeerIds });
    if (ledger && session.level.features.includes('block-builder')) {
      blockBuilder.render(snapshot);
    }
    if (ledger) {
      walletPanel.render(snapshot);
      if (ledger.hasMining) miningPanel.render(snapshot);
      if (attack) attackPanel.render(snapshot);
    }
    peersPanel.render(snapshot, { allowMembership: session.level.features.includes('membership') });
    lookupPanel.renderOrigins(snapshot);
    switch (observatoryTabs.selectedTabId) {
      case 'ring': lookupPanel.render(snapshot); break;
      case 'peer': peerDetail.render(snapshot, session.selectedPeerId, { idFromPrefixOnly: session.level.settings.idFromPrefixOnly }); break;
      case 'messages': messageInspector.render(snapshot); break;
      case 'metrics': metricsPanel.render(snapshot); ledgerMetricsPanel.render(snapshot); break;
      case 'mempool': if (ledger) mempoolView.render(snapshot); break;
      case 'chain': if (ledger) chainView.render(snapshot); break;
      case 'mining-view': if (ledger?.hasMining) miningView.render(snapshot); break;
      case 'forks': if (ledger?.hasMining) forksView.render(snapshot); break;
      case 'attack-view': if (attack) attackView.render(snapshot, { selectedConfirmations: Number(byId('attack-confirmations').value) }); break;
      default: break;
    }
  }

  for (const button of playButtons) {
    button.addEventListener('click', () => {
      if (stageControls.isFrozen) {
        wasRunningBeforeFreeze = false;
        stageControls.setFrozen(false);
      }
      paymentJourney.followActiveStage();
      setRunning(!session.isRunning);
    });
  }
  byId('reset-button').addEventListener('click', () => loadLevel(session.level));
  byId('step-button').addEventListener('click', step);
  byId('advance-button').addEventListener('click', advancePayment);
  byId('speed-select').addEventListener('change', (event) => {
    session.speed = Number(event.target.value);
    client.setSpeed(session.speed);
  });
  byId('latency-scale').addEventListener('change', (event) => client.sendCommand({ action: 'set-latency-scale', latencyScale: Number(event.target.value) }));
  byId('show-maintenance').addEventListener('change', (event) => client.setView({ showMaintenance: event.target.checked }));

  loadLevel(readBlockchainLevelFromUrl());
}

initializeBlockchainPage();
