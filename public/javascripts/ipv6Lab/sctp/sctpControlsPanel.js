import { SCTP_STREAMS } from './sctpCatalog.js';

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
    this.elements.openButton.textContent = isClosed ? 'Abrir asociación' : 'Cerrar asociación (SHUTDOWN)';
    this.elements.openButton.disabled = !isClosed && !isEstablished;
    this.elements.sendButton.disabled = !isEstablished;
    this.elements.loseButton.disabled = !isEstablished || snapshot.isLossArmed;
    this.elements.autoTrafficInput.checked = snapshot.isAutoTrafficEnabled;
    this.elements.cutButton.textContent = isAnyLinkCut ? 'Restaurar el camino principal' : 'Cortar el camino principal';
    this.elements.tickText.textContent = `Tick ${snapshot.tick} · RTO actual ${snapshot.retransmissionTimeoutTicks} ticks`;
  }
}
