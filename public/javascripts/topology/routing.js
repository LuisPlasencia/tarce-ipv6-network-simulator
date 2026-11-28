// Static shortest-path routing (Dijkstra); by default weighted by link latency and using every link
export class RoutingTable {
  constructor(
    topology,
    { getLinkWeight = (link) => link.latencyMs, isLinkUsable = () => true, canTransit = () => true } = {}
  ) {
    this.topology = topology;
    this.getLinkWeight = getLinkWeight;
    this.isLinkUsable = isLinkUsable;
    this.canTransit = canTransit;
    this.previousHopsBySource = new Map();
  }

  getRoute(sourceNodeId, destinationNodeId) {
    if (!this.previousHopsBySource.has(sourceNodeId)) {
      this.previousHopsBySource.set(sourceNodeId, this.computeShortestPaths(sourceNodeId));
    }
    const previousHops = this.previousHopsBySource.get(sourceNodeId);
    const nodeIds = [destinationNodeId];
    const links = [];
    let currentNodeId = destinationNodeId;

    while (currentNodeId !== sourceNodeId) {
      const previousHop = previousHops.get(currentNodeId);
      if (!previousHop) {
        return null;
      }
      nodeIds.unshift(previousHop.nodeId);
      links.unshift(previousHop.link);
      currentNodeId = previousHop.nodeId;
    }
    return { nodeIds, links };
  }

  computeShortestPaths(sourceNodeId) {
    const distanceByNodeId = new Map([[sourceNodeId, 0]]);
    const previousHops = new Map();
    const unvisitedNodeIds = new Set(this.topology.getNodes().map((node) => node.id));

    while (unvisitedNodeIds.size > 0) {
      let closestNodeId = null;
      for (const nodeId of unvisitedNodeIds) {
        const distance = distanceByNodeId.get(nodeId);
        if (distance !== undefined && (closestNodeId === null || distance < distanceByNodeId.get(closestNodeId))) {
          closestNodeId = nodeId;
        }
      }
      if (closestNodeId === null) {
        break;
      }
      unvisitedNodeIds.delete(closestNodeId);
      // End points such as access or data networks can start or end a route but never forward traffic
      if (closestNodeId !== sourceNodeId && !this.canTransit(closestNodeId)) {
        continue;
      }

      for (const { neighborNodeId, link } of this.topology.getNeighbors(closestNodeId)) {
        if (!this.isLinkUsable(link)) {
          continue;
        }
        const candidateDistance = distanceByNodeId.get(closestNodeId) + this.getLinkWeight(link);
        const knownDistance = distanceByNodeId.get(neighborNodeId);
        if (knownDistance === undefined || candidateDistance < knownDistance) {
          distanceByNodeId.set(neighborNodeId, candidateDistance);
          previousHops.set(neighborNodeId, { nodeId: closestNodeId, link });
        }
      }
    }
    return previousHops;
  }
}
