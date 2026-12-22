import { LabClient } from '../engine/labClient.js';

// The running simulation as the page sees it: current settings, play state and the latest snapshot.
// Panels subscribe to 'tick', 'snapshot', 'settings' and 'running' instead of talking to the worker
export class LabSession {
  constructor() {
    this.listenersByEvent = { tick: new Set(), snapshot: new Set(), settings: new Set(), running: new Set(), playback: new Set(), stage: new Set(), launch: new Set() };
    this.settings = null;
    this.isRunning = false;
    this.isAdvancing = false;
    this.speed = 1;
    this.lastSettingsVersion = -1;
    this.latestSnapshot = null;
    this.isIgnoringTicks = false;
    this.client = new LabClient({ onReady: () => {}, onTick: (tick) => this.handleTick(tick), onLaunchResult: (isAccepted) => this.emit('launch', isAccepted) });
  }

  on(eventName, listener) {
    this.listenersByEvent[eventName].add(listener);
  }

  emit(eventName, payload) {
    for (const listener of this.listenersByEvent[eventName]) {
      listener(payload);
    }
  }

  // Ticks already in flight when the editor opens refer to the old network and are ignored
  setIgnoringTicks(isIgnoring) {
    this.isIgnoringTicks = isIgnoring;
  }

  configure(topologyDefinition, settings) {
    if (this.isAdvancing) {
      this.setRunning(false);
    }
    this.settings = structuredClone(settings);
    this.lastSettingsVersion = -1;
    this.latestSnapshot = null;
    this.client.configure(topologyDefinition, this.settings);
    this.emit('settings', this.settings);
  }

  // Settings changed before the next configure (an imported experiment, a new level)
  replaceSettings(settings) {
    this.settings = structuredClone(settings);
    this.emit('settings', this.settings);
  }

  updateSettings(changes) {
    this.settings = { ...this.settings, ...structuredClone(changes) };
    this.client.updateSettings(changes);
    this.emit('settings', this.settings);
  }

  setRunning(shouldRun) {
    this.isRunning = shouldRun;
    this.isAdvancing = false;
    if (shouldRun) {
      this.client.start();
    } else {
      this.client.pause();
    }
    this.emit('running', shouldRun);
  }

  // Plays until the next stage of the guided journey; the engine chooses the speed and stops by itself
  advanceStage() {
    this.isRunning = true;
    this.isAdvancing = true;
    this.client.advanceStage();
    this.emit('running', true);
  }

  finishAdvancing(stageOutcome) {
    this.isRunning = false;
    this.isAdvancing = false;
    this.emit('running', false);
    this.emit('stage', stageOutcome);
  }

  launchDeployment(imageId, nodeId) {
    this.client.launchDeployment(imageId, nodeId);
  }

  crashContainer(podId) {
    this.client.crashContainer(podId);
  }

  setSpeed(simulatedSecondsPerRealSecond) {
    this.speed = simulatedSecondsPerRealSecond;
    this.client.setSpeed(simulatedSecondsPerRealSecond);
  }

  setDemand(accessId, trafficTypeId, demandMbps) {
    this.client.setDemand(accessId, trafficTypeId, demandMbps);
  }

  setLinkState(linkId, isUp) {
    this.client.setLinkState(linkId, isUp);
  }

  handleTick(tick) {
    if (this.isIgnoringTicks) {
      return;
    }
    this.emit('tick', tick);
    if (tick.playbackSpeed && this.isAdvancing) {
      this.emit('playback', tick.playbackSpeed);
    }
    if (tick.snapshot) {
      this.handleSnapshot(tick);
    }
    if (tick.stageOutcome) {
      this.finishAdvancing(tick.stageOutcome);
    }
  }

  handleSnapshot(tick) {
    this.latestSnapshot = tick.snapshot;
    // Agents and the controller also change settings: the page follows the engine's version
    if (tick.snapshot.settingsVersion !== this.lastSettingsVersion) {
      this.lastSettingsVersion = tick.snapshot.settingsVersion;
      this.settings = tick.snapshot.settings;
      this.emit('settings', this.settings);
    }
    this.emit('snapshot', tick.snapshot);
  }
}
