import { TopologyModel } from '../../topology/topologyModel.js';

// Runtime view of the lab network: node roles, edge routers and which links are up
export class LabNetworkModel {
  constructor(topologyDefinition) {
    this.topology = new TopologyModel(topologyDefinition);
    this.nodes = topologyDefinition.nodes;
    this.cloudNode = this.nodes.find((node) => node.type === 'cloud') || null;
    this.routers = this.nodes.filter((node) => node.type === 'router');
    this.accessNetworks = this.nodes.filter((node) => node.type === 'access');
    this.dataNetworks = this.nodes.filter((node) => node.type === 'server');
    this.linkUpById = new Map(topologyDefinition.links.map((link) => [link.id, true]));
    this.edgeRouterIdByAccessId = new Map(
      this.accessNetworks.map((access) => {
        const routerNeighbor = this.topology.getNeighbors(access.id).find(({ neighborNodeId }) => this.getNode(neighborNodeId).type === 'router');
        return [access.id, routerNeighbor ? routerNeighbor.neighborNodeId : null];
      })
    );
  }

  getNode(nodeId) {
    return this.topology.getNode(nodeId);
  }

  getLink(linkId) {
    return this.topology.getLink(linkId);
  }

  getLinks() {
    return this.topology.getLinks();
  }

  isLinkUp(linkId) {
    return this.linkUpById.get(linkId) !== false;
  }

  setLinkUp(linkId, isUp) {
    this.linkUpById.set(linkId, isUp);
  }

  getEdgeRouterId(accessId) {
    return this.edgeRouterIdByAccessId.get(accessId) || null;
  }

  isRouter(nodeId) {
    const node = this.getNode(nodeId);
    return Boolean(node) && node.type === 'router';
  }

  getControlChannelLatencyMs() {
    return this.cloudNode ? this.cloudNode.controlChannelLatencyMs : 0;
  }
}
