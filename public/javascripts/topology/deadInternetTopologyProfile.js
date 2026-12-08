import { normalizeTopologyDefinition } from './topologySchema.js';
import { suggestRouterAddress, suggestServerAddress, suggestAccessSubnet } from './addressPlanner.js';
import {
  ACCESS_TECHNOLOGIES,
  DEFAULT_ACCESS_TECHNOLOGY,
  CORE_LINK_DEFAULTS,
  SERVER_SERVICES,
  DEFAULT_SERVER_SERVICE
} from './networkCatalog.js';
import { tr } from '../i18n/language.js';

// Topology rules of the dead Internet simulator (IPv4 access subnets that host agent populations)
export const DEAD_INTERNET_TOPOLOGY_PROFILE = {
  normalize(rawDefinition) {
    return normalizeTopologyDefinition(rawDefinition);
  },

  createNodeDefaults(nodeType, definition, createUniqueId) {
    switch (nodeType) {
      case 'router': {
        const id = createUniqueId('R');
        return { id, type: 'router', label: id, ip: suggestRouterAddress(definition) };
      }
      case 'access': {
        const technology = ACCESS_TECHNOLOGIES[DEFAULT_ACCESS_TECHNOLOGY];
        return {
          id: createUniqueId(tr('acceso-', 'access-')),
          type: 'access',
          label: tr(`Acceso ${technology.label}`, `${technology.label} access`),
          accessTechnology: DEFAULT_ACCESS_TECHNOLOGY,
          subnet: suggestAccessSubnet(definition),
          hostedAgentClasses: [...technology.defaultHostedClasses]
        };
      }
      case 'server':
        return {
          id: createUniqueId(tr('servidor-', 'server-')),
          type: 'server',
          label: SERVER_SERVICES[DEFAULT_SERVER_SERVICE].label,
          service: DEFAULT_SERVER_SERVICE,
          ip: suggestServerAddress(definition)
        };
      default:
        throw new Error(`Unknown node type: ${nodeType}`);
    }
  },

  // A link that touches an access network takes the typical parameters of its technology
  getLinkDefaults(sourceNode, targetNode) {
    const accessNode = [sourceNode, targetNode].find((node) => node.type === 'access');
    const technology = accessNode ? ACCESS_TECHNOLOGIES[accessNode.accessTechnology] : null;
    return { ...(technology ? technology.linkDefaults : CORE_LINK_DEFAULTS) };
  }
};
