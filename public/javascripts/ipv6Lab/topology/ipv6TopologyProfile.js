import { normalizeTopologyDefinition } from '../../topology/topologySchema.js';
import { ACCESS_TECHNOLOGIES, DEFAULT_ACCESS_TECHNOLOGY, createDefaultFiveGConfiguration } from '../catalog/accessTechnologies.js';
import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import {
  suggestRouterLoopback,
  suggestSrv6Locator,
  suggestAccessPrefix,
  suggestDataNetworkPrefix
} from '../addressing/ipv6AddressPlanner.js';
import {
  IPV6_NODE_TYPES,
  CORE_LINK_DEFAULTS,
  DATA_NETWORK_LINK_DEFAULTS,
  DEFAULT_ROUTER_RESOURCES,
  DEFAULT_CONTROL_CHANNEL_LATENCY_MS
} from './ipv6NodeTypes.js';
import { tr } from '../../i18n/language.js';

function normalizeDemand(rawDemand, technologyId) {
  const defaults = ACCESS_TECHNOLOGIES[technologyId] ? ACCESS_TECHNOLOGIES[technologyId].defaultDemandMbps : {};
  return Object.fromEntries(
    TRAFFIC_TYPES.map((trafficType) => {
      const value = rawDemand ? Number(rawDemand[trafficType.id]) : NaN;
      return [trafficType.id, Number.isFinite(value) ? value : defaults[trafficType.id] || 0];
    })
  );
}

function normalizeFiveGConfiguration(rawConfiguration) {
  const defaults = createDefaultFiveGConfiguration();
  const configuration = rawConfiguration || {};
  return {
    prbSharePercentBySlice: { ...defaults.prbSharePercentBySlice, ...(configuration.prbSharePercentBySlice || {}) },
    transportLatencyMs: Number.isFinite(configuration.transportLatencyMs) ? configuration.transportLatencyMs : defaults.transportLatencyMs,
    centralUpfLatencyMs: Number.isFinite(configuration.centralUpfLatencyMs)
      ? configuration.centralUpfLatencyMs
      : defaults.centralUpfLatencyMs,
    upfPlacementBySlice: { ...defaults.upfPlacementBySlice, ...(configuration.upfPlacementBySlice || {}) }
  };
}

function normalizeIpv6NodeProperties(rawNode) {
  if (rawNode.type === 'access') {
    const technology = ACCESS_TECHNOLOGIES[rawNode.accessTechnology];
    return {
      demandMbpsByType: normalizeDemand(rawNode.demandMbpsByType, rawNode.accessTechnology),
      capacityMbps: Number.isFinite(rawNode.capacityMbps) ? rawNode.capacityMbps : technology ? technology.capacityMbps : 0,
      fiveG: rawNode.accessTechnology === '5g' ? normalizeFiveGConfiguration(rawNode.fiveG) : undefined
    };
  }
  if (rawNode.type === 'router') {
    return {
      cpuMillicores: Number.isFinite(rawNode.cpuMillicores) ? rawNode.cpuMillicores : DEFAULT_ROUTER_RESOURCES.cpuMillicores,
      memoryMiB: Number.isFinite(rawNode.memoryMiB) ? rawNode.memoryMiB : DEFAULT_ROUTER_RESOURCES.memoryMiB
    };
  }
  if (rawNode.type === 'cloud') {
    return {
      controlChannelLatencyMs: Number.isFinite(rawNode.controlChannelLatencyMs)
        ? rawNode.controlChannelLatencyMs
        : DEFAULT_CONTROL_CHANNEL_LATENCY_MS
    };
  }
  return {};
}

export function createAccessTechnologyChanges(technologyId) {
  const technology = ACCESS_TECHNOLOGIES[technologyId];
  return {
    accessTechnology: technologyId,
    capacityMbps: technology.capacityMbps,
    demandMbpsByType: { ...technology.defaultDemandMbps },
    fiveG: technologyId === '5g' ? createDefaultFiveGConfiguration() : undefined
  };
}

// Topology rules of the IPv6 slicing lab: IPv6 prefixes, router resources for containers, a cloud for orchestration
export const IPV6_TOPOLOGY_PROFILE = {
  normalize(rawDefinition) {
    const definition = normalizeTopologyDefinition(rawDefinition, {
      nodeTypes: IPV6_NODE_TYPES,
      normalizeNodeProperties: normalizeIpv6NodeProperties
    });
    for (const node of definition.nodes) {
      if (node.fiveG === undefined) {
        delete node.fiveG;
      }
    }
    return definition;
  },

  createNodeDefaults(nodeType, definition, createUniqueId) {
    switch (nodeType) {
      case 'router': {
        const id = createUniqueId('R');
        return {
          id,
          type: 'router',
          label: id,
          loopback: suggestRouterLoopback(definition),
          srv6Locator: suggestSrv6Locator(definition),
          ...DEFAULT_ROUTER_RESOURCES
        };
      }
      case 'access': {
        const technology = ACCESS_TECHNOLOGIES[DEFAULT_ACCESS_TECHNOLOGY];
        const changes = createAccessTechnologyChanges(DEFAULT_ACCESS_TECHNOLOGY);
        return {
          id: createUniqueId('RA'),
          type: 'access',
          label: tr(`Acceso ${technology.label}`, `${technology.label} access`),
          prefix: suggestAccessPrefix(definition),
          ...changes
        };
      }
      case 'server':
        return {
          id: createUniqueId('DN'),
          type: 'server',
          label: tr('Red de datos', 'Data network'),
          prefix: suggestDataNetworkPrefix(definition)
        };
      default:
        throw new Error(`Unknown node type: ${nodeType}`);
    }
  },

  getLinkDefaults(sourceNode, targetNode) {
    const accessNode = [sourceNode, targetNode].find((node) => node.type === 'access');
    if (accessNode) {
      return { ...ACCESS_TECHNOLOGIES[accessNode.accessTechnology].linkDefaults };
    }
    if ([sourceNode, targetNode].some((node) => node.type === 'server')) {
      return { ...DATA_NETWORK_LINK_DEFAULTS };
    }
    return { ...CORE_LINK_DEFAULTS };
  }
};
