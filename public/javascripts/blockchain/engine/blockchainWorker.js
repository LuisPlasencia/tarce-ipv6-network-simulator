import { BlockchainEngine } from './blockchainEngine.js';
import { createLedgerExtension } from './ledgerExtension.js';

const TICK_INTERVAL_MS = 50;
const SNAPSHOT_INTERVAL_SECONDS = 0.25;
const MAXIMUM_TRANSMISSIONS_PER_TICK = 70;
const STEP_INCREMENT_SECONDS = 0.01;
const MAXIMUM_STEP_SECONDS = 30;
const STEP_MESSAGES_SHOWN = 4;

let engine = null;
let isRunning = false;
let simulatedSecondsPerRealSecond = 1;
let showMaintenance = false;
let lastSnapshotTime = -Infinity;
let tickTimer = null;

function selectTransmissions(transmissions) {
  const visible = transmissions.filter((transmission) => showMaintenance || transmission.category !== 'maintenance');
  return visible.slice(0, MAXIMUM_TRANSMISSIONS_PER_TICK);
}

function postTick(forceSnapshot, extra = {}) {
  const shouldSnapshot = forceSnapshot || engine.now() - lastSnapshotTime >= SNAPSHOT_INTERVAL_SECONDS;
  if (shouldSnapshot) {
    lastSnapshotTime = engine.now();
  }
  self.postMessage({
    type: 'tick',
    currentTime: engine.now(),
    transmissions: selectTransmissions(engine.drainTransmissions()),
    snapshot: shouldSnapshot ? engine.buildSnapshot() : null,
    ...extra
  });
}

function countVisibleActivity() {
  const sentByCategory = engine.peerNetwork.counters.messagesByCategory;
  const visibleMessages = Object.entries(sentByCategory).reduce((total, [category, count]) => total + (showMaintenance || category !== 'maintenance' ? count : 0), 0);
  return visibleMessages + (engine.eventCount || 0);
}

// Advances until something visible happens (a message that is not hidden maintenance, or an event) and stops there
function step() {
  const startTime = engine.now();
  const startActivity = countVisibleActivity();
  const firstMessageId = engine.peerNetwork.log.nextMessageId;
  while (engine.now() < startTime + MAXIMUM_STEP_SECONDS && countVisibleActivity() === startActivity) {
    engine.advanceTo(engine.now() + STEP_INCREMENT_SECONDS);
  }
  const stepMessages = engine.peerNetwork.log.entries
    .filter((entry) => entry.messageId >= firstMessageId && (showMaintenance || entry.category !== 'maintenance'))
    .slice(0, STEP_MESSAGES_SHOWN);
  postTick(true, { stepMessages, stepEvents: engine.events.filter((event) => event.time > startTime) });
}

function tick() {
  if (!engine || !isRunning) {
    return;
  }
  const startedAt = performance.now();
  engine.advanceTo(engine.now() + (simulatedSecondsPerRealSecond * TICK_INTERVAL_MS) / 1000);
  postTick(false);
  const elapsedMs = performance.now() - startedAt;
  tickTimer = setTimeout(tick, Math.max(0, TICK_INTERVAL_MS - elapsedMs));
}

self.onmessage = (event) => {
  const message = event.data;
  switch (message.type) {
    case 'configure':
      clearTimeout(tickTimer);
      isRunning = false;
      engine = new BlockchainEngine({
        topologyDefinition: message.topologyDefinition,
        settings: message.settings,
        extensions: message.settings.capabilities.ledger ? [createLedgerExtension] : []
      });
      lastSnapshotTime = -Infinity;
      postTick(true);
      break;
    case 'start':
      if (!isRunning) {
        isRunning = true;
        tick();
      }
      break;
    case 'pause':
      isRunning = false;
      clearTimeout(tickTimer);
      break;
    case 'step':
      if (engine) {
        isRunning = false;
        clearTimeout(tickTimer);
        step();
      }
      break;
    case 'set-speed':
      simulatedSecondsPerRealSecond = message.simulatedSecondsPerRealSecond;
      break;
    case 'set-view':
      showMaintenance = message.showMaintenance;
      break;
    case 'command':
      if (engine) {
        engine.handleCommand(message.command);
        if (!isRunning) {
          engine.advanceTo(engine.now());
          postTick(true);
        }
      }
      break;
    case 'inspect':
      if (engine) {
        self.postMessage({ type: 'inspection', kind: message.kind, identifier: message.identifier, result: engine.inspect(message.kind, message.identifier) });
      }
      break;
    case 'inspect-message':
      if (engine) {
        self.postMessage({ type: 'message-detail', requestId: message.requestId, entry: engine.findMessage(message.messageId) });
      }
      break;
    default:
      break;
  }
};
