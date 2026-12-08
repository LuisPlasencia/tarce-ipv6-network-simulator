import { NODE_TYPES } from './networkCatalog.js';
import { tr } from '../i18n/language.js';

const DEFAULT_GRID_SPACING = 120;
const DEFAULT_GRID_COLUMNS = 5;

function assertCondition(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function normalizeDeadInternetNodeProperties(rawNode) {
  return rawNode.type === 'access' ? { hostedAgentClasses: [...(rawNode.hostedAgentClasses || [])] } : {};
}

// Checks the structure of an imported topology and fills optional fields; semantic checks live in the validator
export function normalizeTopologyDefinition(
  rawDefinition,
  { nodeTypes = NODE_TYPES, normalizeNodeProperties = normalizeDeadInternetNodeProperties } = {}
) {
  assertCondition(rawDefinition && typeof rawDefinition === 'object', tr('El archivo no contiene un objeto JSON.', 'The file does not contain a JSON object.'));
  assertCondition(Array.isArray(rawDefinition.nodes), tr('Falta la lista "nodes".', 'The "nodes" list is missing.'));
  assertCondition(Array.isArray(rawDefinition.links), tr('Falta la lista "links".', 'The "links" list is missing.'));

  const nodeIds = new Set();
  const nodes = rawDefinition.nodes.map((rawNode, nodeIndex) => {
    assertCondition(typeof rawNode.id === 'string' && rawNode.id.length > 0, tr(`El nodo ${nodeIndex + 1} no tiene "id".`, `Node ${nodeIndex + 1} has no "id".`));
    assertCondition(!nodeIds.has(rawNode.id), tr(`El id de nodo "${rawNode.id}" está repetido.`, `The node id "${rawNode.id}" is repeated.`));
    assertCondition(rawNode.type in nodeTypes, tr(`El nodo "${rawNode.id}" tiene un tipo desconocido: "${rawNode.type}".`, `Node "${rawNode.id}" has an unknown type: "${rawNode.type}".`));
    nodeIds.add(rawNode.id);

    const hasPosition = rawNode.position && Number.isFinite(rawNode.position.x) && Number.isFinite(rawNode.position.y);
    return {
      ...rawNode,
      label: typeof rawNode.label === 'string' ? rawNode.label : rawNode.id,
      ...normalizeNodeProperties(rawNode),
      position: hasPosition
        ? { x: rawNode.position.x, y: rawNode.position.y }
        : {
            x: (nodeIndex % DEFAULT_GRID_COLUMNS) * DEFAULT_GRID_SPACING,
            y: Math.floor(nodeIndex / DEFAULT_GRID_COLUMNS) * DEFAULT_GRID_SPACING
          }
    };
  });

  const linkIds = new Set();
  const links = rawDefinition.links.map((rawLink, linkIndex) => {
    assertCondition(typeof rawLink.id === 'string' && rawLink.id.length > 0, tr(`El enlace ${linkIndex + 1} no tiene "id".`, `Link ${linkIndex + 1} has no "id".`));
    assertCondition(!linkIds.has(rawLink.id), tr(`El id de enlace "${rawLink.id}" está repetido.`, `The link id "${rawLink.id}" is repeated.`));
    assertCondition(nodeIds.has(rawLink.source) && nodeIds.has(rawLink.target), tr(`El enlace "${rawLink.id}" apunta a un nodo inexistente.`, `Link "${rawLink.id}" points to a node that does not exist.`));
    linkIds.add(rawLink.id);
    return {
      id: rawLink.id,
      source: rawLink.source,
      target: rawLink.target,
      latencyMs: Number(rawLink.latencyMs),
      bandwidthMbps: Number(rawLink.bandwidthMbps),
      lossRate: Number(rawLink.lossRate)
    };
  });

  return {
    name: typeof rawDefinition.name === 'string' ? rawDefinition.name : tr('Topología importada', 'Imported topology'),
    description: typeof rawDefinition.description === 'string' ? rawDefinition.description : '',
    nodes,
    links
  };
}
