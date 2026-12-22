import { LabEngine } from './labEngine.js';
import { GuidedAdvancer } from './guidedAdvancer.js';

const TICK_INTERVAL_MS = 50;
// Only limits what is animated; the fluid model always includes every flow
const MAXIMUM_TRANSMISSIONS_PER_TICK = 60;
// Guided stages can run in slow motion, so their snapshots follow the real clock
const TICKS_PER_GUIDED_SNAPSHOT = 4;

let labEngine = null;
let guidedAdvancer = null;
let tickCount = 0;
let isRunning = false;
let simulatedSecondsPerRealSecond = 1;

function advanceLab() {
  if (!isRunning || !labEngine) {
    return;
  }
  const isGuided = Boolean(guidedAdvancer?.isActive);
  const playbackSpeed = isGuided ? guidedAdvancer.playbackSpeed() : simulatedSecondsPerRealSecond;
  const stageOutcome = isGuided ? guidedAdvancer.check() : null;
  if (stageOutcome) {
    isRunning = false;
  } else {
    labEngine.advanceTo(labEngine.currentTime + (TICK_INTERVAL_MS / 1000) * playbackSpeed);
    labEngine.journeyFollower?.catchUp({ isGuided });
  }
  tickCount += 1;
  if (stageOutcome || (isGuided && tickCount % TICKS_PER_GUIDED_SNAPSHOT === 0)) {
    labEngine.refreshSnapshot();
  }
  self.postMessage({
    type: 'tick',
    currentTime: labEngine.currentTime,
    playbackSpeed,
    stageOutcome,
    transmissions: labEngine.drainTransmissions().slice(-MAXIMUM_TRANSMISSIONS_PER_TICK),
    snapshot: labEngine.takeSnapshot()
  });
}

function setRunningFreely(shouldRun) {
  isRunning = shouldRun;
  guidedAdvancer?.cancel();
  if (shouldRun) {
    labEngine?.journeyFollower?.release();
  }
}

function publishPausedSnapshot() {
  if (isRunning || !labEngine) {
    return;
  }
  labEngine.refreshSnapshot();
  self.postMessage({ type: 'tick', currentTime: labEngine.currentTime, transmissions: [], snapshot: labEngine.takeSnapshot() });
}

self.onmessage = (event) => {
  const command = event.data;
  switch (command.type) {
    case 'configure':
      labEngine = new LabEngine({ topologyDefinition: command.topologyDefinition, settings: command.settings });
      guidedAdvancer = labEngine.journeyFollower ? new GuidedAdvancer({ follower: labEngine.journeyFollower, getNow: () => labEngine.currentTime }) : null;
      self.postMessage({ type: 'ready' });
      publishPausedSnapshot();
      break;
    case 'start':
      setRunningFreely(true);
      break;
    case 'pause':
      setRunningFreely(false);
      break;
    case 'advance-stage':
      isRunning = Boolean(guidedAdvancer?.start());
      break;
    case 'launch-deployment':
      if (labEngine) {
        self.postMessage({ type: 'launch-result', isAccepted: labEngine.launchDeployment(command) });
      }
      publishPausedSnapshot();
      break;
    case 'crash-container':
      if (labEngine) {
        labEngine.crashContainer(command.podId);
      }
      publishPausedSnapshot();
      break;
    case 'set-speed':
      simulatedSecondsPerRealSecond = command.simulatedSecondsPerRealSecond;
      break;
    case 'update-settings':
      if (labEngine) {
        labEngine.updateSettings(command.changes);
      }
      publishPausedSnapshot();
      break;
    case 'set-demand':
      if (labEngine) {
        labEngine.setDemand(command.accessId, command.trafficTypeId, command.demandMbps);
      }
      publishPausedSnapshot();
      break;
    case 'set-link-state':
      if (labEngine) {
        labEngine.setLinkState(command.linkId, command.isUp);
      }
      publishPausedSnapshot();
      break;
  }
};

setInterval(advanceLab, TICK_INTERVAL_MS);
