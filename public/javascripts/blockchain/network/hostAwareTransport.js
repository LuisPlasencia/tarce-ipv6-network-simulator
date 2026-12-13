const LOCAL_DELIVERY_SECONDS = 0.0001;

// Several peers can live on one host (a Sybil attacker runs many IPv6 addresses on one machine): routes are
// computed between hosts, and messages between two peers of the same host never touch the network
export class HostAwareTransport {
  constructor(ipTransport, hostOf) {
    this.ipTransport = ipTransport;
    this.hostOf = hostOf;
  }

  setLatencyScale(latencyScale) {
    this.ipTransport.setLatencyScale(latencyScale);
  }

  get latencyScale() {
    return this.ipTransport.latencyScale;
  }

  describeDelivery(fromPeerId, toPeerId, bytes) {
    const fromHost = this.hostOf(fromPeerId);
    const toHost = this.hostOf(toPeerId);
    if (fromHost === toHost) {
      return { nodePath: [fromHost], linkIds: [], hopDelaysMs: [], delaySeconds: LOCAL_DELIVERY_SECONDS, routerHops: 0 };
    }
    return this.ipTransport.describeDelivery(fromHost, toHost, bytes);
  }

  roundTripSeconds(fromPeerId, toPeerId) {
    const fromHost = this.hostOf(fromPeerId);
    const toHost = this.hostOf(toPeerId);
    return fromHost === toHost ? 2 * LOCAL_DELIVERY_SECONDS : this.ipTransport.roundTripSeconds(fromHost, toHost);
  }
}
