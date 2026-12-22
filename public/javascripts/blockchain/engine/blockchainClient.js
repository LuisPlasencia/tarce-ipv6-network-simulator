import { withLanguageQuery } from '../../i18n/language.js';

// Page-side wrapper of the blockchain Worker
export class BlockchainClient {
  constructor({ onTick, onMessageDetail, onInspection = () => {} }) {
    this.worker = new Worker(withLanguageQuery(new URL('./blockchainWorker.js', import.meta.url)), { type: 'module' });
    this.nextRequestId = 1;
    this.worker.onmessage = (event) => {
      const message = event.data;
      if (message.type === 'tick') {
        onTick(message);
      } else if (message.type === 'message-detail') {
        onMessageDetail(message);
      } else if (message.type === 'inspection') {
        onInspection(message);
      }
    };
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

  setView({ showMaintenance }) {
    this.worker.postMessage({ type: 'set-view', showMaintenance });
  }

  sendCommand(command) {
    this.worker.postMessage({ type: 'command', command });
  }

  step() {
    this.worker.postMessage({ type: 'step' });
  }

  // Plays until the user's payment reaches its next stage and pauses there
  advanceStage() {
    this.worker.postMessage({ type: 'advance-stage' });
  }

  setFilter({ mode, nodeId }) {
    this.worker.postMessage({ type: 'set-filter', mode, nodeId });
  }

  inspect(kind, identifier) {
    this.worker.postMessage({ type: 'inspect', kind, identifier });
  }

  inspectMessage(messageId) {
    const requestId = this.nextRequestId++;
    this.worker.postMessage({ type: 'inspect-message', messageId, requestId });
    return requestId;
  }
}
