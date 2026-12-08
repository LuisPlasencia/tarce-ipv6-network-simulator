import { SCTP_STREAMS } from './sctpCatalog.js';
import { tr } from '../../i18n/language.js';

// Buttons of the SCTP level: open or close the association, send NGAP messages, provoke a loss, cut a path
export class SctpControlsPanel {
  constructor(elements) {
    this.elements = elements;
    elements.streamSelect.replaceChildren(
      ...SCTP_STREAMS.map((stream) => {
        const option = document.createElement('option');
        option.value = String(stream.id);
        option.textContent = stream.label;
        return option;
      })
    );
  }

  bindActions({ onOpenToggle, onSendMessage, onAutoTrafficChange, onLoseNextPacket, onPrimaryPathToggle }) {
    this.elements.openButton.addEventListener('click', onOpenToggle);
    this.elements.sendButton.addEventListener('click', () => onSendMessage(Number(this.elements.streamSelect.value)));
    this.elements.autoTrafficInput.addEventListener('change', () => onAutoTrafficChange(this.elements.autoTrafficInput.checked));
    this.elements.loseButton.addEventListener('click', onLoseNextPacket);
    this.elements.cutButton.addEventListener('click', onPrimaryPathToggle);
  }

  update(snapshot, isAnyLinkCut) {
    const isClosed = snapshot.state === 'closed';
    const isEstablished = snapshot.state === 'established';
    this.elements.stateBadge.textContent = snapshot.stateLabel;
    this.elements.stateBadge.dataset.state = snapshot.state;
    this.elements.openButton.textContent = isClosed ? tr('Abrir asociación', 'Open association') : tr('Cerrar asociación (SHUTDOWN)', 'Close association (SHUTDOWN)');
    this.elements.openButton.disabled = !isClosed && !isEstablished;
    this.elements.sendButton.disabled = !isEstablished;
    this.elements.loseButton.disabled = !isEstablished || snapshot.isLossArmed;
    this.elements.autoTrafficInput.checked = snapshot.isAutoTrafficEnabled;
    this.elements.cutButton.textContent = isAnyLinkCut ? tr('Restaurar el camino principal', 'Restore the primary path') : tr('Cortar el camino principal', 'Cut the primary path');
    this.elements.tickText.textContent = tr(`Tick ${snapshot.tick} · RTO actual ${snapshot.retransmissionTimeoutTicks} ticks`, `Tick ${snapshot.tick} · current RTO ${snapshot.retransmissionTimeoutTicks} ticks`);
  }
}
