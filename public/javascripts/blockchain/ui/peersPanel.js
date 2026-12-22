import { tr } from '../../i18n/language.js';
import { createElement, createButton } from './domHelpers.js';

// Membership controls: each terminal can join the ring, leave it politely or fail without warning
export class PeersPanel {
  constructor({ listElement, churnRateInput, churnRateOutput, churnFailureInput, onCommand, onPeerSelected }) {
    this.listElement = listElement;
    this.onCommand = onCommand;
    this.onPeerSelected = onPeerSelected;
    this.churnRateInput = churnRateInput;
    this.churnRateOutput = churnRateOutput;
    this.churnFailureInput = churnFailureInput;
    const sendChurn = () => {
      const eventsPerMinute = Number(churnRateInput.value);
      churnRateOutput.textContent = eventsPerMinute === 0 ? tr('apagado', 'off') : tr(`${eventsPerMinute} por minuto`, `${eventsPerMinute} per minute`);
      onCommand({ action: 'churn', churn: { eventsPerMinute, failureShare: churnFailureInput.checked ? 0.5 : 0 } });
    };
    churnRateInput?.addEventListener('change', sendChurn);
    churnRateInput?.addEventListener('input', () => {
      churnRateOutput.textContent = Number(churnRateInput.value) === 0 ? tr('apagado', 'off') : tr(`${churnRateInput.value} por minuto`, `${churnRateInput.value} per minute`);
    });
    churnFailureInput?.addEventListener('change', sendChurn);
  }

  resetChurnControls() {
    if (this.churnRateInput) {
      this.churnRateInput.value = '0';
      this.churnRateOutput.textContent = tr('apagado', 'off');
    }
  }

  render(snapshot, { allowMembership }) {
    const rows = snapshot.peers.slice().sort((first, second) => first.chordId - second.chordId).map((peer) => {
      const row = createElement('li', `peer-row${peer.isOnline ? ' is-online' : ''}${peer.isCrashed ? ' is-crashed' : ''}`);
      const name = createButton(`${peer.peerId} · #${peer.chordId}`, 'peer-name', () => this.onPeerSelected(peer.peerId));
      name.disabled = !peer.isOnline;
      const status = createElement('span', 'peer-status', peer.isOnline
        ? (peer.state?.isJoined ? tr('en el anillo', 'on the ring') : tr('uniéndose…', 'joining…'))
        : (peer.isCrashed ? tr('apagado', 'switched off') : tr('fuera, encendido', 'off the ring, on')));
      row.append(name, status);
      if (allowMembership) {
        const actions = createElement('span', 'peer-actions');
        if (peer.isOnline) {
          actions.append(
            createButton(tr('Salir', 'Leave'), 'tool-button', () => this.onCommand({ action: 'leave', peerId: peer.peerId })),
            createButton(tr('Fallar', 'Fail'), 'tool-button tool-button-danger', () => this.onCommand({ action: 'fail', peerId: peer.peerId }))
          );
        } else {
          actions.append(createButton(peer.isCrashed ? tr('Encender', 'Switch on') : tr('Unir', 'Join'), 'tool-button', () => this.onCommand({ action: 'join', peerId: peer.peerId })));
        }
        row.appendChild(actions);
      }
      return row;
    });
    this.listElement.replaceChildren(...rows);
  }
}
