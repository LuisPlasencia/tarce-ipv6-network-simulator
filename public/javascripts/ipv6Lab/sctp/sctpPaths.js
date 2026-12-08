import { TopologyModel } from '../../topology/topologyModel.js';
import { RoutingTable } from '../../topology/routing.js';
import { buildAddressInPrefix } from '../addressing/ipv6Addressing.js';
import { tr } from '../../i18n/language.js';

const INTERFACE_IDENTIFIERS = [0x1, 0x2];

// Two paths that share as little as possible: a multihomed endpoint has one address per interface, so the
// secondary path first tries to avoid every link of the primary one, including the access link
export function computeSctpPaths(definition, clientId, serverId, failedLinkIds) {
  const dataDefinition = { ...definition, nodes: definition.nodes.filter((node) => node.type !== 'cloud') };
  const topology = new TopologyModel(dataDefinition);
  const canTransit = (nodeId) => topology.getNode(nodeId).type === 'router';
  const primaryRoute = new RoutingTable(topology, { canTransit }).getRoute(clientId, serverId);
  if (!primaryRoute) {
    return [];
  }
  const primaryLinkIds = new Set(primaryRoute.links.map((link) => link.id));
  let secondaryRoute = new RoutingTable(topology, { canTransit, isLinkUsable: (link) => !primaryLinkIds.has(link.id) }).getRoute(clientId, serverId);
  if (!secondaryRoute) {
    const coreLinkIds = new Set(primaryRoute.links.filter((link) => link.source !== clientId && link.target !== clientId).map((link) => link.id));
    secondaryRoute = new RoutingTable(topology, { canTransit, isLinkUsable: (link) => !coreLinkIds.has(link.id) }).getRoute(clientId, serverId);
  }
  const client = topology.getNode(clientId);
  const server = topology.getNode(serverId);
  return [primaryRoute, secondaryRoute].filter(Boolean).map((route, routeIndex) => ({
    label: routeIndex === 0 ? tr('principal', 'primary') : tr('secundario', 'secondary'),
    nodeIds: route.nodeIds,
    linkIds: route.links.map((link) => link.id),
    hopDelaysMs: route.links.map((link) => link.latencyMs),
    isUp: !route.links.some((link) => failedLinkIds.has(link.id)),
    localAddress: buildAddressInPrefix(client.prefix, INTERFACE_IDENTIFIERS[routeIndex]),
    remoteAddress: buildAddressInPrefix(server.prefix, INTERFACE_IDENTIFIERS[routeIndex])
  }));
}
