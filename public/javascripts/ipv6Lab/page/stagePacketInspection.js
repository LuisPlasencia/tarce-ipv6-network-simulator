const PACKET_HIT_DISTANCE_PX = 9;

// Hover and click on packets drawn over the graph: hover works on the frozen view, a click on a moving
// packet freezes it first so the card describes what is on screen
export class StagePacketInspection {
  constructor({ stageElement, packetRenderer, packetInspector, freezeControl, describeHit }) {
    this.stageElement = stageElement;
    this.packetRenderer = packetRenderer;
    this.packetInspector = packetInspector;
    this.freezeControl = freezeControl;
    this.describeHit = describeHit;
    this.lastPointerPoint = null;

    stageElement.addEventListener('pointerdown', (event) => {
      this.lastPointerPoint = this.toStagePoint(event);
    });
    stageElement.addEventListener('pointermove', (event) => this.handlePointerMove(event));
    stageElement.addEventListener('pointerleave', () => packetInspector.hideTooltip());
    stageElement.addEventListener('click', (event) => this.handleClick(event));
  }

  toStagePoint(event) {
    const bounds = this.stageElement.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  // Taps on the graph that land on a packet are about the packet, not about the link or node below it
  isPointerOnPacket() {
    return Boolean(this.lastPointerPoint && this.packetRenderer.findPacketAt(this.lastPointerPoint, PACKET_HIT_DISTANCE_PX));
  }

  handlePointerMove(event) {
    if (!this.freezeControl.isFrozen || event.pointerType === 'touch') {
      return;
    }
    const point = this.toStagePoint(event);
    const hit = this.packetRenderer.findPacketAt(point, PACKET_HIT_DISTANCE_PX);
    this.stageElement.classList.toggle('is-over-packet', Boolean(hit));
    if (hit) {
      this.packetInspector.showTooltip(this.describeHit(hit), point);
    } else {
      this.packetInspector.hideTooltip();
    }
  }

  handleClick(event) {
    if (event.target.closest('.stage-toolbar, .packet-card')) {
      return;
    }
    const hit = this.packetRenderer.findPacketAt(this.toStagePoint(event), PACKET_HIT_DISTANCE_PX);
    if (!hit) {
      return;
    }
    this.freezeControl.setFrozen(true);
    this.packetInspector.hideTooltip();
    this.packetRenderer.setSelectedTransmission(hit.transmission);
    this.packetInspector.showCard(this.describeHit(hit));
  }

  reset() {
    this.packetInspector.hideTooltip();
    this.packetInspector.hideCard();
    this.packetRenderer.setSelectedTransmission(null);
  }
}
