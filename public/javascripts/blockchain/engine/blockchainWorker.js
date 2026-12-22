import { BlockchainEngine } from './blockchainEngine.js';
import { createLedgerExtension } from './ledgerExtension.js';
import { ActivityReader } from './activityReader.js';
import { MessageFilter, FILTER_MODES } from './messageFilter.js';
import { StageAdvancer } from './stageAdvancer.js';

const TICK_INTERVAL_MS = 50;
const SNAPSHOT_INTERVAL_SECONDS = 0.25;
const MAXIMUM_TRANSMISSIONS_PER_TICK = 70;
const STEP_INCREMENT_SECONDS = 0.01;
const MAXIMUM_STEP_SECONDS = 30;
// Following a payment, the next message may be the block that includes it, and mining takes a while
const MAXIMUM_PAYMENT_STEP_SECONDS = 120;
const STEP_MESSAGES_SHOWN = 12;
const MESSAGES_PER_TICK = 6;
const EVENTS_PER_TICK = 3;

const messageFilter = new MessageFilter();
let engine = null;
let activityReader = null;
let stageAdvancer = null;
let isRunning = false;
let simulatedSecondsPerRealSecond = 1;
let lastSnapshotTime = -Infinity;
let tickTimer = null;

function playbackSpeed() {
  return stageAdvancer?.isActive ? stageAdvancer.playbackSpeed() : simulatedSecondsPerRealSecond;
}

// Running freely only events are told, unless the student follows something specific; then messages are told too
function selectNarration({ messages, events }, { tellsEveryMessage = false } = {}) {
  let toldMessages = messages;
  if (!tellsEveryMessage && messageFilter.mode === FILTER_MODES.ALL) {
    toldMessages = stageAdvancer?.isActive ? messages.filter((message) => message.paymentStage) : [];
  }
  return { messages: toldMessages.slice(0, tellsEveryMessage ? STEP_MESSAGES_SHOWN : MESSAGES_PER_TICK), events: events.slice(-EVENTS_PER_TICK) };
}

function buildSnapshot() {
  const snapshot = engine.buildSnapshot();
  snapshot.followedPayment = engine.paymentFollower?.describe() ?? null;
  return snapshot;
}

function postTick(forceSnapshot, extra = {}) {
  const shouldSnapshot = forceSnapshot || engine.now() - lastSnapshotTime >= SNAPSHOT_INTERVAL_SECONDS;
  if (shouldSnapshot) {
    lastSnapshotTime = engine.now();
  }
  self.postMessage({
    type: 'tick',
    currentTime: engine.now(),
    playbackSpeed: playbackSpeed(),
    transmissions: activityReader.readTransmissions(MAXIMUM_TRANSMISSIONS_PER_TICK),
    narration: extra.narration ?? selectNarration(activityReader.readActivity()),
    snapshot: shouldSnapshot ? buildSnapshot() : null,
    ...extra
  });
}

// Advances until something the filter lets through happens (a message or an event) and stops there
function step() {
  const startTime = engine.now();
  const maximumSeconds = messageFilter.mode === FILTER_MODES.PAYMENT ? MAXIMUM_PAYMENT_STEP_SECONDS : MAXIMUM_STEP_SECONDS;
  let activity = activityReader.readActivity();
  while (engine.now() < startTime + maximumSeconds && activity.messages.length + activity.events.length === 0) {
    engine.advanceTo(engine.now() + STEP_INCREMENT_SECONDS);
    activity = activityReader.readActivity();
  }
  engine.paymentFollower?.catchUp();
  const narration = selectNarration(activity, { tellsEveryMessage: true });
  postTick(true, { narration, isStep: true, isStepEmpty: narration.messages.length + narration.events.length === 0 });
}

function stop() {
  isRunning = false;
  stageAdvancer?.cancel();
  clearTimeout(tickTimer);
}

function tick() {
  if (!engine || !isRunning) {
    return;
  }
  const startedAt = performance.now();
  engine.advanceTo(engine.now() + (playbackSpeed() * TICK_INTERVAL_MS) / 1000);
  if (stageAdvancer.isActive) {
    // The narration is chosen before checking: once the stage is reached the advance is over
    const narration = selectNarration(activityReader.readActivity());
    const outcome = stageAdvancer.check();
    if (outcome) {
      isRunning = false;
      postTick(true, { narration, stageOutcome: outcome });
      return;
    }
    postTick(false, { narration });
  } else {
    engine.paymentFollower?.catchUp();
    postTick(false);
  }
  const elapsedMs = performance.now() - startedAt;
  tickTimer = setTimeout(tick, Math.max(0, TICK_INTERVAL_MS - elapsedMs));
}

function startTicking() {
  if (!isRunning) {
    isRunning = true;
    tick();
  }
}

self.onmessage = (event) => {
  const message = event.data;
  switch (message.type) {
    case 'configure':
      stop();
      engine = new BlockchainEngine({
        topologyDefinition: message.topologyDefinition,
        settings: message.settings,
        extensions: message.settings.capabilities.ledger ? [createLedgerExtension] : []
      });
      activityReader = new ActivityReader(engine, messageFilter);
      stageAdvancer = new StageAdvancer(engine);
      lastSnapshotTime = -Infinity;
      postTick(true);
      break;
    case 'start':
      startTicking();
      break;
    case 'pause':
      stop();
      break;
    case 'step':
      if (engine) {
        stop();
        step();
      }
      break;
    case 'advance-stage':
      if (engine) {
        stop();
        if (stageAdvancer.start()) startTicking();
      }
      break;
    case 'set-filter':
      messageFilter.configure(message);
      break;
    case 'set-speed':
      simulatedSecondsPerRealSecond = message.simulatedSecondsPerRealSecond;
      break;
    case 'set-view':
      messageFilter.showMaintenance = message.showMaintenance;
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
