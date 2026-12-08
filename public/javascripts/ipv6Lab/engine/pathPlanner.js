import { RoutingTable } from '../../topology/routing.js';
import { tr } from '../../i18n/language.js';

const REFERENCE_BANDWIDTH_MBPS = 100000;
const MINIMUM_IGP_COST = 1;

export const ROUTING_ALGORITHMS = {
  igp: { label: tr('IGP (coste según ancho de banda)', 'IGP (cost by bandwidth)'), flexAlgorithmNumber: 0 },
  flexAlgoLatency: { label: tr('Flex-Algo 128 (mínima latencia)', 'Flex-Algo 128 (lowest latency)'), flexAlgorithmNumber: 128 }
};

// One routing table per algorithm (IS-IS/OSPF-like cost or Flex-Algo minimum delay); tables are rebuilt after link changes
export class PathPlanner {
  constructor(networkModel) {
    this.networkModel = networkModel;
    this.routingTablesByAlgorithm = new Map();
  }

  invalidate() {
    this.routingTablesByAlgorithm.clear();
  }

  getRoutingTable(algorithmId) {
    if (!this.routingTablesByAlgorithm.has(algorithmId)) {
      const getLinkWeight =
        algorithmId === 'flexAlgoLatency'
          ? (link) => link.latencyMs
          : (link) => Math.max(MINIMUM_IGP_COST, REFERENCE_BANDWIDTH_MBPS / link.bandwidthMbps);
      this.routingTablesByAlgorithm.set(
        algorithmId,
        new RoutingTable(this.networkModel.topology, {
          getLinkWeight,
          isLinkUsable: (link) => this.networkModel.isLinkUp(link.id),
          canTransit: (nodeId) => this.networkModel.isRouter(nodeId)
        })
      );
    }
    return this.routingTablesByAlgorithm.get(algorithmId);
  }

  // Flex-Algo 128 only carries the slices marked as low latency
  selectAlgorithm(slice, settings) {
    return settings.flexAlgoEnabled && Boolean(slice && slice.isLowLatency) ? 'flexAlgoLatency' : 'igp';
  }

  findPath(sourceNodeId, destinationNodeId, algorithmId) {
    return this.getRoutingTable(algorithmId).getRoute(sourceNodeId, destinationNodeId);
  }

  // Anycast-like choice: the reachable data network with the lowest propagation latency
  findNearestDataNetworkPath(accessId, algorithmId) {
    let bestPath = null;
    let bestLatencyMs = Infinity;
    for (const dataNetwork of this.networkModel.dataNetworks) {
      const path = this.findPath(accessId, dataNetwork.id, algorithmId);
      if (!path) {
        continue;
      }
      const latencyMs = path.links.reduce((total, link) => total + link.latencyMs, 0);
      if (latencyMs < bestLatencyMs) {
        bestLatencyMs = latencyMs;
        bestPath = path;
      }
    }
    return bestPath;
  }
}
