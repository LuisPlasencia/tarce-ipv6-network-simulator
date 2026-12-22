export const FILTER_MODES = { ALL: 'all', PAYMENT: 'payment', NODE: 'node' };
export const MESSAGE_FLOWS = { IN: 'in', OUT: 'out' };

const EVENT_NODE_FIELDS = ['peerId', 'clientId', 'ownerPeerId', 'lostPeerId'];

// What the student wants to see: everything, only the user's payment, or only what one node sends and receives.
// It applies alike to the packets on the graph, the narrator and "Step"
export class MessageFilter {
  constructor() {
    this.mode = FILTER_MODES.ALL;
    this.nodeId = null;
    this.showMaintenance = false;
  }

  configure({ mode, nodeId }) {
    this.mode = mode;
    this.nodeId = nodeId;
  }

  acceptsMessage(message) {
    if (message.category === 'maintenance' && !this.showMaintenance) return false;
    if (this.mode === FILTER_MODES.PAYMENT) return Boolean(message.paymentStage);
    if (this.mode === FILTER_MODES.NODE) return message.fromPeerId === this.nodeId || message.toPeerId === this.nodeId;
    return true;
  }

  acceptsEvent(event) {
    if (this.mode === FILTER_MODES.PAYMENT) return Boolean(event.paymentStage);
    if (this.mode === FILTER_MODES.NODE) return EVENT_NODE_FIELDS.some((field) => event[field] === this.nodeId);
    return true;
  }

  flowOf(message) {
    if (this.mode !== FILTER_MODES.NODE) return null;
    return message.fromPeerId === this.nodeId ? MESSAGE_FLOWS.OUT : MESSAGE_FLOWS.IN;
  }
}
