import { FILTER_MODES } from '../engine/messageFilter.js';
import { createSelectOption } from '../ui/domHelpers.js';

// Buttons to choose which messages the graph, the narrator and "Step" show: all, the user's payment or one node
export class MessageFilterBar {
  constructor({ buttons, nodeSelect, terminalIds, onChange }) {
    this.buttons = buttons;
    this.nodeSelect = nodeSelect;
    this.onChange = onChange;
    this.mode = FILTER_MODES.ALL;
    nodeSelect.replaceChildren(...terminalIds.map((terminalId) => createSelectOption(terminalId, terminalId)));
    for (const button of buttons) {
      button.addEventListener('click', () => this.setMode(button.dataset.messageFilter));
    }
    nodeSelect.addEventListener('change', () => this.setMode(FILTER_MODES.NODE));
  }

  // The filtered node, or null when the filter is not on a node
  get nodeId() {
    return this.mode === FILTER_MODES.NODE ? this.nodeSelect.value : null;
  }

  setMode(mode) {
    this.mode = mode;
    for (const button of this.buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.messageFilter === mode));
    }
    this.onChange({ mode, nodeId: this.nodeId });
  }

  // Choosing a node on the graph or the ring also chooses it here; the filter only changes if it is on a node
  suggestNode(nodeId) {
    if (![...this.nodeSelect.options].some((option) => option.value === nodeId)) return;
    this.nodeSelect.value = nodeId;
    if (this.mode === FILTER_MODES.NODE) this.setMode(FILTER_MODES.NODE);
  }

  leavePaymentMode() {
    if (this.mode === FILTER_MODES.PAYMENT) this.setMode(FILTER_MODES.ALL);
  }
}
