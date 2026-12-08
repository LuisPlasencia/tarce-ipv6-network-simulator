import { withLanguageQuery } from '../../i18n/language.js';

export class LabClient {
  constructor({ onReady, onTick }) {
    this.worker = new Worker(withLanguageQuery(new URL('./labWorker.js', import.meta.url)), { type: 'module' });
    this.worker.onmessage = (event) => {
      if (event.data.type === 'ready') {
        onReady();
      } else if (event.data.type === 'tick') {
        onTick(event.data);
      }
    };
    this.worker.onerror = (error) => console.error('IPv6 lab worker error', error);
  }

  configure(topologyDefinition, settings) {
    this.worker.postMessage({ type: 'configure', topologyDefinition, settings });
  }

  start() {
    this.worker.postMessage({ type: 'start' });
  }

  pause() {
    this.worker.postMessage({ type: 'pause' });
  }

  setSpeed(simulatedSecondsPerRealSecond) {
    this.worker.postMessage({ type: 'set-speed', simulatedSecondsPerRealSecond });
  }

  updateSettings(changes) {
    this.worker.postMessage({ type: 'update-settings', changes });
  }

  setDemand(accessId, trafficTypeId, demandMbps) {
    this.worker.postMessage({ type: 'set-demand', accessId, trafficTypeId, demandMbps });
  }

  setLinkState(linkId, isUp) {
    this.worker.postMessage({ type: 'set-link-state', linkId, isUp });
  }
}
