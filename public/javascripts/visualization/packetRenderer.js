const MAXIMUM_ANIMATED_PACKETS = 400;
const PACKET_RADIUS_PX = 4;
// Hop durations are a visual scale (a few hundred ms) so packets are visible; the engine keeps real latencies
const BASE_HOP_ANIMATION_MS = 350;
const ANIMATION_MS_PER_LATENCY_MS = 10;
const MAXIMUM_HOP_ANIMATION_MS = 1000;
const DROP_MARKER_DURATION_MS = 600;
const DROP_MARKER_SIZE_PX = 5;
const DIMMED_PACKET_OPACITY = 0.15;
const SELECTION_RING_RADIUS_PX = 9;

function interpolate(start, end, progress) {
  return { x: start.x + (end.x - start.x) * progress, y: start.y + (end.y - start.y) * progress };
}

// Draws transmissions moving along node paths; the caller decides the colour and shape of each one
export class PacketRenderer {
  constructor(canvasElement, topologyView, { resolveColor, resolveShape = () => 'circle' }) {
    this.resolveColor = resolveColor;
    this.resolveShape = resolveShape;
    this.canvas = canvasElement;
    this.context = canvasElement.getContext('2d');
    this.topologyView = topologyView;
    this.animatedPackets = [];
    // Animation runs on its own clock so that the view can be frozen without losing the packets in flight
    this.animationClockMs = 0;
    this.lastFrameTimestamp = null;
    this.isFrozen = false;
    this.animationSlowdown = 1;
    this.isEmphasized = null;
    this.selectedTransmission = null;
    this.prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(canvasElement.parentElement);
    this.resizeCanvas();
    requestAnimationFrame((timestamp) => this.drawFrame(timestamp));
  }

  resizeCanvas() {
    const pixelRatio = window.devicePixelRatio || 1;
    const { clientWidth, clientHeight } = this.canvas.parentElement;
    this.canvas.width = clientWidth * pixelRatio;
    this.canvas.height = clientHeight * pixelRatio;
    this.canvas.style.width = `${clientWidth}px`;
    this.canvas.style.height = `${clientHeight}px`;
    this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  setFrozen(isFrozen) {
    this.isFrozen = isFrozen;
  }

  // Values above 1 make packets travel more slowly, to follow them by eye at low simulation speeds
  setAnimationSlowdown(slowdownFactor) {
    this.animationSlowdown = Math.max(1, slowdownFactor);
  }

  // Packets that do not match are drawn faded; null shows every packet normally
  setEmphasis(isEmphasized) {
    this.isEmphasized = isEmphasized;
  }

  setSelectedTransmission(transmission) {
    this.selectedTransmission = transmission;
  }

  // Hop a given transmission is crossing, or null once its animation has finished
  getTransmissionHopIndex(transmission) {
    const packet = this.animatedPackets.find((candidate) => candidate.transmission === transmission);
    return packet ? packet.lastHopIndex ?? 0 : null;
  }

  // Returns the drawn packet closest to the point (canvas CSS pixels), with the hop it is crossing
  findPacketAt(point, maximumDistancePx = 8) {
    let closestPacket = null;
    let closestDistance = maximumDistancePx;
    for (const packet of this.animatedPackets) {
      if (!packet.lastPosition) {
        continue;
      }
      const distance = Math.hypot(packet.lastPosition.x - point.x, packet.lastPosition.y - point.y);
      if (distance <= closestDistance) {
        closestDistance = distance;
        closestPacket = packet;
      }
    }
    return closestPacket
      ? { transmission: closestPacket.transmission, hopIndex: closestPacket.lastHopIndex, position: closestPacket.lastPosition }
      : null;
  }

  addTransmissions(transmissions) {
    if (this.prefersReducedMotion) {
      return;
    }
    const startedAt = this.animationClockMs;
    for (const transmission of transmissions) {
      if (this.animatedPackets.length >= MAXIMUM_ANIMATED_PACKETS) {
        return;
      }
      const hopDurationsMs = transmission.hopDelaysMs.map(
        (hopDelayMs) =>
          Math.min(MAXIMUM_HOP_ANIMATION_MS, BASE_HOP_ANIMATION_MS + hopDelayMs * ANIMATION_MS_PER_LATENCY_MS) *
          (transmission.animationSlowdown || this.animationSlowdown)
      );
      this.animatedPackets.push({
        transmission,
        nodePath: transmission.nodePath,
        dropped: transmission.dropped,
        color: this.resolveColor(transmission),
        shape: this.resolveShape(transmission),
        startedAt,
        hopDurationsMs,
        totalDurationMs: hopDurationsMs.reduce((total, duration) => total + duration, 0)
      });
    }
  }

  clear() {
    this.animatedPackets = [];
  }

  drawFrame(timestamp) {
    if (this.lastFrameTimestamp !== null && !this.isFrozen) {
      this.animationClockMs += timestamp - this.lastFrameTimestamp;
    }
    this.lastFrameTimestamp = timestamp;
    const { clientWidth, clientHeight } = this.canvas.parentElement;
    this.context.clearRect(0, 0, clientWidth, clientHeight);
    this.animatedPackets = this.animatedPackets.filter((packet) => this.drawPacket(packet, this.animationClockMs));
    requestAnimationFrame((nextTimestamp) => this.drawFrame(nextTimestamp));
  }

  // Returns false once the packet animation has finished
  drawPacket(packet, clockMs) {
    let elapsedMs = clockMs - packet.startedAt;
    packet.lastPosition = null;
    if (elapsedMs < 0) {
      return true;
    }
    if (elapsedMs >= packet.totalDurationMs) {
      const markerElapsedMs = elapsedMs - packet.totalDurationMs;
      if (!packet.dropped || markerElapsedMs >= DROP_MARKER_DURATION_MS) {
        return false;
      }
      const lastNodePosition = this.topologyView.getRenderedNodePosition(packet.nodePath[packet.nodePath.length - 1]);
      if (!lastNodePosition) {
        return false;
      }
      this.drawDropMarker(lastNodePosition, 1 - markerElapsedMs / DROP_MARKER_DURATION_MS);
      return true;
    }

    let hopIndex = 0;
    while (elapsedMs > packet.hopDurationsMs[hopIndex]) {
      elapsedMs -= packet.hopDurationsMs[hopIndex];
      hopIndex += 1;
    }
    const hopStartPosition = this.topologyView.getRenderedNodePosition(packet.nodePath[hopIndex]);
    const hopEndPosition = this.topologyView.getRenderedNodePosition(packet.nodePath[hopIndex + 1]);
    if (!hopStartPosition || !hopEndPosition) {
      return false;
    }
    const position = interpolate(hopStartPosition, hopEndPosition, elapsedMs / packet.hopDurationsMs[hopIndex]);
    packet.lastPosition = position;
    packet.lastHopIndex = hopIndex;
    this.context.save();
    if (this.isEmphasized && !this.isEmphasized(packet.transmission)) {
      this.context.globalAlpha = DIMMED_PACKET_OPACITY;
    }
    if (packet.shape === 'diamond') {
      this.drawControlDiamond(position, packet.color);
    } else {
      this.drawPacketDot(position, packet.color);
    }
    this.context.restore();
    if (packet.transmission === this.selectedTransmission) {
      this.drawSelectionRing(position);
    }
    return true;
  }

  drawSelectionRing(position) {
    const context = this.context;
    context.beginPath();
    context.arc(position.x, position.y, SELECTION_RING_RADIUS_PX, 0, Math.PI * 2);
    context.lineWidth = 2;
    context.strokeStyle = '#1B2A3A';
    context.stroke();
  }

  drawPacketDot(position, color) {
    const context = this.context;
    context.beginPath();
    context.arc(position.x, position.y, PACKET_RADIUS_PX, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.lineWidth = 1;
    context.strokeStyle = '#1B2A3A';
    context.stroke();
  }

  drawControlDiamond(position, color) {
    const context = this.context;
    const halfSize = PACKET_RADIUS_PX + 1;
    context.beginPath();
    context.moveTo(position.x, position.y - halfSize);
    context.lineTo(position.x + halfSize, position.y);
    context.lineTo(position.x, position.y + halfSize);
    context.lineTo(position.x - halfSize, position.y);
    context.closePath();
    context.fillStyle = color;
    context.fill();
    context.lineWidth = 1;
    context.strokeStyle = '#FFFFFF';
    context.stroke();
  }

  drawDropMarker(position, opacity) {
    const context = this.context;
    context.save();
    context.globalAlpha = opacity;
    context.strokeStyle = '#C62828';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(position.x - DROP_MARKER_SIZE_PX, position.y - DROP_MARKER_SIZE_PX);
    context.lineTo(position.x + DROP_MARKER_SIZE_PX, position.y + DROP_MARKER_SIZE_PX);
    context.moveTo(position.x + DROP_MARKER_SIZE_PX, position.y - DROP_MARKER_SIZE_PX);
    context.lineTo(position.x - DROP_MARKER_SIZE_PX, position.y + DROP_MARKER_SIZE_PX);
    context.stroke();
    context.restore();
  }
}
