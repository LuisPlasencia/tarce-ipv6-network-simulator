import { helpMode } from './helpMode.js';

// Explains a node of the graph when the pointer rests on it with "Mostrar ayuda" on.
// describeNode(node) returns the tooltip content, or null for nodes without explanation
export function attachTopologyNodeHelp({ topologyView, getNode, describeNode }) {
  topologyView.onNodeHover(
    (nodeId, position) => {
      const node = getNode(nodeId);
      const content = node ? describeNode(node) : null;
      if (content) {
        helpMode.showHelp(content, position);
      }
    },
    () => helpMode.hideHelp()
  );
}
