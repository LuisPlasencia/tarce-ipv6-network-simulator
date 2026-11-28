// Returns the ids of the given nodes that cannot be reached from the first one through the given links
export function findUnreachableNodeIds(nodes, links) {
  if (nodes.length === 0) {
    return [];
  }
  const neighborsByNodeId = new Map(nodes.map((node) => [node.id, []]));
  for (const link of links) {
    if (neighborsByNodeId.has(link.source) && neighborsByNodeId.has(link.target)) {
      neighborsByNodeId.get(link.source).push(link.target);
      neighborsByNodeId.get(link.target).push(link.source);
    }
  }
  const reachedNodeIds = new Set([nodes[0].id]);
  const pendingNodeIds = [nodes[0].id];
  while (pendingNodeIds.length > 0) {
    for (const neighborNodeId of neighborsByNodeId.get(pendingNodeIds.pop())) {
      if (!reachedNodeIds.has(neighborNodeId)) {
        reachedNodeIds.add(neighborNodeId);
        pendingNodeIds.push(neighborNodeId);
      }
    }
  }
  return nodes.filter((node) => !reachedNodeIds.has(node.id)).map((node) => node.id);
}
