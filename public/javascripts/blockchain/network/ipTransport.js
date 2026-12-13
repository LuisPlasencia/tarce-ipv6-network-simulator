import { TopologyModel } from '../../topology/topologyModel.js';
import { RoutingTable } from '../../topology/routing.js';

const BITS_PER_BYTE = 8;
const ROUTER_PROCESSING_MS = 0.05;

// The IPv6 underlay: Dijkstra routes between terminals (only routers forward) and the delay of each hop
export class IpTransport {
  constructor(topologyDefinition) {
    this.topology = new TopologyModel(topologyDefinition);
    this.routing = new RoutingTable(this.topology, {
      canTransit: (nodeId) => this.topology.getNode(nodeId)?.type === 'router'
    });
    this.pathCache = new Map();
    this.latencyScale = 1;
  }

  // Multiplies the propagation delay of every link (routes do not change, since all links scale alike)
  setLatencyScale(latencyScale) {
    this.latencyScale = latencyScale;
  }

  getPath(fromNodeId, toNodeId) {
    const cacheKey = `${fromNodeId}>${toNodeId}`;
    if (!this.pathCache.has(cacheKey)) {
      this.pathCache.set(cacheKey, this.routing.getRoute(fromNodeId, toNodeId));
    }
    return this.pathCache.get(cacheKey);
  }

  // Per-hop delay of a packet of the given size: propagation + serialization + a small processing time
  describeDelivery(fromNodeId, toNodeId, bytes) {
    const path = this.getPath(fromNodeId, toNodeId);
    if (!path) {
      return null;
    }
    const hopDelaysMs = path.links.map(
      (link) => link.latencyMs * this.latencyScale + (bytes * BITS_PER_BYTE) / (link.bandwidthMbps * 1000) + ROUTER_PROCESSING_MS
    );
    return {
      nodePath: path.nodeIds,
      linkIds: path.links.map((link) => link.id),
      hopDelaysMs,
      delaySeconds: hopDelaysMs.reduce((total, delay) => total + delay, 0) / 1000,
      routerHops: path.nodeIds.length - 2
    };
  }

  roundTripSeconds(fromNodeId, toNodeId) {
    const outward = this.describeDelivery(fromNodeId, toNodeId, 100);
    const back = this.describeDelivery(toNodeId, fromNodeId, 100);
    return outward && back ? outward.delaySeconds + back.delaySeconds : Infinity;
  }
}
