const FOLLOWED_PACKET_SLOWDOWN = 6;

// Sends one slow, highlighted packet along a flow's path and reports the hop it is crossing, so the analyser
// can show what each router does while the packet moves
export class PacketFollower {
  constructor({ packetRenderer, getSnapshot, onHopChange, onFinished }) {
    this.packetRenderer = packetRenderer;
    this.getSnapshot = getSnapshot;
    this.onHopChange = onHopChange;
    this.onFinished = onFinished;
    this.followedTransmission = null;
    this.lastHopIndex = -1;
  }

  follow(flowId) {
    const snapshot = this.getSnapshot();
    const flow = snapshot ? snapshot.flows.find((candidate) => candidate.id === flowId) : null;
    if (!flow || flow.nodeIds.length < 2) {
      return false;
    }
    const transmission = {
      kind: 'user',
      flowId: flow.id,
      sliceId: flow.sliceId,
      trafficTypeId: flow.trafficTypeId,
      nodePath: [...flow.nodeIds],
      hopDelaysMs: flow.hopLatenciesMs.slice(1),
      dropped: false,
      animationSlowdown: FOLLOWED_PACKET_SLOWDOWN
    };
    this.followedTransmission = transmission;
    this.lastHopIndex = -1;
    this.packetRenderer.addTransmissions([transmission]);
    this.packetRenderer.setSelectedTransmission(transmission);
    requestAnimationFrame(() => this.track(flow.id));
    return true;
  }

  track(flowId) {
    const transmission = this.followedTransmission;
    if (!transmission) {
      return;
    }
    const hopIndex = this.packetRenderer.getTransmissionHopIndex(transmission);
    if (hopIndex === null) {
      this.followedTransmission = null;
      this.packetRenderer.setSelectedTransmission(null);
      this.onFinished(flowId);
      return;
    }
    if (hopIndex !== this.lastHopIndex) {
      this.lastHopIndex = hopIndex;
      this.onHopChange(flowId, transmission.nodePath[hopIndex], transmission.nodePath[hopIndex + 1]);
    }
    requestAnimationFrame(() => this.track(flowId));
  }

  stop() {
    this.followedTransmission = null;
  }
}
