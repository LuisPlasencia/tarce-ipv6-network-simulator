import { LabEngine } from './labEngine.js';

const TICK_INTERVAL_MS = 50;
// Only limits what is animated; the fluid model always includes every flow
const MAXIMUM_TRANSMISSIONS_PER_TICK = 60;

let labEngine = null;
let isRunning = false;
let simulatedSecondsPerRealSecond = 1;

function advanceLab() {
  if (!isRunning || !labEngine) {
    return;
  }
  labEngine.advanceTo(labEngine.currentTime + (TICK_INTERVAL_MS / 1000) * simulatedSecondsPerRealSecond);
  self.postMessage({
    type: 'tick',
    currentTime: labEngine.currentTime,
    transmissions: labEngine.drainTransmissions().slice(-MAXIMUM_TRANSMISSIONS_PER_TICK),
    snapshot: labEngine.takeSnapshot()
  });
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
      self.postMessage({ type: 'ready' });
      publishPausedSnapshot();
      break;
    case 'start':
      isRunning = true;
      break;
    case 'pause':
      isRunning = false;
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
