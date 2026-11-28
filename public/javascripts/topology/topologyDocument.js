export const CHANGE_TYPES = {
  RELOADED: 'reloaded',
  STRUCTURE: 'structure',
  PROPERTIES: 'properties',
  POSITION: 'position'
};

// Editable copy of a topology definition; every mutation notifies the listeners with the kind of change.
// The profile supplies what depends on the kind of network: normalisation and default values of new elements.
export class TopologyDocument {
  constructor(topologyDefinition, topologyProfile) {
    this.topologyProfile = topologyProfile;
    this.changeListeners = new Set();
    this.load(topologyDefinition);
  }

  load(topologyDefinition) {
    this.definition = this.topologyProfile.normalize(structuredClone(topologyDefinition));
    this.notify(CHANGE_TYPES.RELOADED);
  }

  toDefinition() {
    return structuredClone(this.definition);
  }

  onChange(listener) {
    this.changeListeners.add(listener);
  }

  notify(changeType) {
    for (const listener of this.changeListeners) {
      listener(changeType);
    }
  }

  getNode(nodeId) {
    return this.definition.nodes.find((node) => node.id === nodeId) || null;
  }

  getLink(linkId) {
    return this.definition.links.find((link) => link.id === linkId) || null;
  }

  createUniqueId(prefix) {
    const usedIds = new Set([...this.definition.nodes, ...this.definition.links].map((element) => element.id));
    let sequenceNumber = 1;
    while (usedIds.has(`${prefix}${sequenceNumber}`)) {
      sequenceNumber += 1;
    }
    return `${prefix}${sequenceNumber}`;
  }

  addNode(nodeType, position) {
    const node = this.createNodeDefaults(nodeType);
    node.position = { x: position.x, y: position.y };
    this.definition.nodes.push(node);
    this.notify(CHANGE_TYPES.STRUCTURE);
    return node;
  }

  createNodeDefaults(nodeType) {
    return this.topologyProfile.createNodeDefaults(nodeType, this.definition, (prefix) => this.createUniqueId(prefix));
  }

  updateNode(nodeId, changes) {
    Object.assign(this.getNode(nodeId), changes);
    this.notify(CHANGE_TYPES.PROPERTIES);
  }

  moveNode(nodeId, position) {
    this.getNode(nodeId).position = { x: position.x, y: position.y };
    this.notify(CHANGE_TYPES.POSITION);
  }

  removeNode(nodeId) {
    this.definition.nodes = this.definition.nodes.filter((node) => node.id !== nodeId);
    this.definition.links = this.definition.links.filter((link) => link.source !== nodeId && link.target !== nodeId);
    this.notify(CHANGE_TYPES.STRUCTURE);
  }

  hasLinkBetween(firstNodeId, secondNodeId) {
    return this.definition.links.some(
      (link) =>
        (link.source === firstNodeId && link.target === secondNodeId) ||
        (link.source === secondNodeId && link.target === firstNodeId)
    );
  }

  // Returns null when the link would be a self-loop or a duplicate
  addLink(sourceNodeId, targetNodeId) {
    if (sourceNodeId === targetNodeId || this.hasLinkBetween(sourceNodeId, targetNodeId)) {
      return null;
    }
    const link = {
      id: this.createUniqueId(`${sourceNodeId}-${targetNodeId}-`),
      source: sourceNodeId,
      target: targetNodeId,
      ...this.getLinkDefaults(sourceNodeId, targetNodeId)
    };
    this.definition.links.push(link);
    this.notify(CHANGE_TYPES.STRUCTURE);
    return link;
  }

  getLinkDefaults(sourceNodeId, targetNodeId) {
    return this.topologyProfile.getLinkDefaults(this.getNode(sourceNodeId), this.getNode(targetNodeId));
  }

  updateLink(linkId, changes) {
    Object.assign(this.getLink(linkId), changes);
    this.notify(CHANGE_TYPES.PROPERTIES);
  }

  removeLink(linkId) {
    this.definition.links = this.definition.links.filter((link) => link.id !== linkId);
    this.notify(CHANGE_TYPES.STRUCTURE);
  }
}
