import { TopologyModel } from '../../topology/topologyModel.js';
import { RoutingTable } from '../../topology/routing.js';
import { tr } from '../../i18n/language.js';

const FALLBACK_LOSS = 0;

// Primary path (minimum latency) and an alternative that avoids the primary links: the two IPv6 paths of a multihomed association
export function computeMultihomedPaths(definition, sourceNodeId, destinationNodeId, failedLinkIds) {
  const dataDefinition = { ...definition, nodes: definition.nodes.filter((node) => node.type !== 'cloud') };
  const topology = new TopologyModel(dataDefinition);
  const canTransit = (nodeId) => topology.getNode(nodeId).type === 'router';
  const primaryRoute = new RoutingTable(topology, { canTransit }).getRoute(sourceNodeId, destinationNodeId);
  if (!primaryRoute) {
    return [];
  }
  // The access link is shared by both paths (single-homed access); every other link of the primary path is avoided
  const avoidedLinkIds = new Set(primaryRoute.links.filter((link) => link.source !== sourceNodeId && link.target !== sourceNodeId).map((link) => link.id));
  const secondaryRoute = new RoutingTable(topology, {
    canTransit,
    isLinkUsable: (link) => !avoidedLinkIds.has(link.id)
  }).getRoute(sourceNodeId, destinationNodeId);
  return [primaryRoute, secondaryRoute]
    .filter(Boolean)
    .map((route, routeIndex) => ({
      label: routeIndex === 0 ? tr('principal', 'primary') : tr('secundario', 'secondary'),
      nodeIds: route.nodeIds,
      linkIds: route.links.map((link) => link.id),
      isUp: !route.links.some((link) => failedLinkIds.has(link.id)),
      baseRoundTripMs: 2 * route.links.reduce((total, link) => total + link.latencyMs, 0),
      baseLoss: 1 - route.links.reduce((delivered, link) => delivered * (1 - link.lossRate), 1)
    }));
}

// Adds the current queueing delay and congestion loss measured by the lab (best-effort slice) to each path
export function applyNetworkConditions(paths, linkSnapshots) {
  return paths.map((path) => {
    let queueMs = 0;
    let deliveredFraction = 1 - path.baseLoss;
    for (const linkId of path.linkIds) {
      const sliceResult = linkSnapshots && linkSnapshots[linkId] && linkSnapshots[linkId].bySlice.default;
      if (sliceResult) {
        queueMs += sliceResult.queueDelayMs;
        deliveredFraction *= 1 - sliceResult.lossRatio;
      }
    }
    return { ...path, roundTripMs: Math.max(1, path.baseRoundTripMs + 2 * queueMs), lossProbability: Math.max(FALLBACK_LOSS, 1 - deliveredFraction) };
  });
}
