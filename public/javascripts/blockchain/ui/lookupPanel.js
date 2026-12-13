import { tr } from '../../i18n/language.js';
import { createElement, createTable } from './domHelpers.js';
import { formatMilliseconds } from './blockchainFormat.js';

// find_successor launched by the user, and the result of the latest ones with their overlay and IPv6 cost
export class LookupPanel {
  constructor({ originSelect, keyInput, button, resultsElement, onLookup }) {
    this.originSelect = originSelect;
    this.keyInput = keyInput;
    this.resultsElement = resultsElement;
    button.addEventListener('click', () => {
      if (originSelect.value && keyInput.value.trim()) {
        onLookup(originSelect.value, keyInput.value.trim());
      }
    });
    keyInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        button.click();
      }
    });
  }

  renderOrigins(snapshot) {
    const joined = snapshot.peers.filter((peer) => peer.state?.isJoined);
    const previous = this.originSelect.value;
    const signature = joined.map((peer) => peer.peerId).join(',');
    if (signature !== this.originSignature) {
      this.originSignature = signature;
      this.originSelect.replaceChildren(...joined.map((peer) => {
        const option = createElement('option', '', `${peer.peerId} (#${peer.chordId})`);
        option.value = peer.peerId;
        return option;
      }));
      if (joined.some((peer) => peer.peerId === previous)) {
        this.originSelect.value = previous;
      }
    }
  }

  render(snapshot) {
    this.renderOrigins(snapshot);
    const lookups = snapshot.lookups.slice().reverse();
    if (lookups.length === 0) {
      this.resultsElement.replaceChildren(createElement('p', 'panel-hint', tr('Todavía no has buscado ninguna clave.', 'You have not looked up any key yet.')));
      return;
    }
    const rows = lookups.map((lookup) => {
      const overlayPath = lookup.overlayHops.map((hop) => `${hop.peerId}`).join(' → ');
      const routerHops = lookup.ipHops.reduce((total, hop) => total + hop.routerHops, 0);
      const latency = lookup.completedAt !== null ? formatMilliseconds(lookup.completedAt - lookup.startedAt) : tr('en curso', 'in progress');
      const owner = lookup.ownerPeerId
        ? `${lookup.ownerPeerId}${lookup.idealOwnerPeerId && lookup.idealOwnerPeerId !== lookup.ownerPeerId ? ` ✗ (${tr('debería ser', 'should be')} ${lookup.idealOwnerPeerId})` : ' ✓'}`
        : '…';
      return [`${lookup.keyLabel} → #${lookup.key}`, overlayPath, String(lookup.hopCount ?? '…'), String(routerHops), latency, owner];
    });
    const wrapper = createElement('div', 'table-scroll');
    wrapper.appendChild(createTable(
      [tr('Clave', 'Key'), tr('Saltos del overlay', 'Overlay hops'), 'n', tr('Routers cruzados', 'Routers crossed'), tr('Latencia', 'Latency'), tr('Responsable', 'Owner')],
      rows
    ));
    this.resultsElement.replaceChildren(wrapper);
  }
}
