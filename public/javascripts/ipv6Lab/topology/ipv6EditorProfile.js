import { IPV6_PROPERTY_FIELDS } from './ipv6PropertyFields.js';
import { IPV6_TOPOLOGY_PROFILE } from './ipv6TopologyProfile.js';
import { validateIpv6Topology } from './ipv6TopologyValidator.js';
import { createTopologyRepository } from '../../topology/topologyRepository.js';

const IPV6_TOPOLOGIES = createTopologyRepository('/api/ipv6-topologies');

export function requiresCloud(settings) {
  return !settings || !settings.capabilities || settings.capabilities.controlPlane || settings.capabilities.cluster;
}

export const IPV6_EDITOR_PROFILE = {
  propertyFields: IPV6_PROPERTY_FIELDS,
  normalizeTopology: (rawDefinition) => IPV6_TOPOLOGY_PROFILE.normalize(rawDefinition),
  validate: (definition, settings) => validateIpv6Topology(definition, { requiresCloud: requiresCloud(settings) }),
  fetchPresetSummaries: IPV6_TOPOLOGIES.fetchSummaries,
  fetchPreset: IPV6_TOPOLOGIES.fetchTopology
};

export const fetchIpv6Topology = IPV6_TOPOLOGIES.fetchTopology;
