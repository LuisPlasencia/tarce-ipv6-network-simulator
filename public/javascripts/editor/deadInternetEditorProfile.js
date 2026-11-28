import { DEAD_INTERNET_PROPERTY_FIELDS } from './deadInternetPropertyFields.js';
import { DEAD_INTERNET_TOPOLOGY_PROFILE } from '../topology/deadInternetTopologyProfile.js';
import { validateTopology } from '../topology/topologyValidator.js';
import { fetchTopology, fetchTopologySummaries } from '../topology/topologyRepository.js';

// Everything the generic editor needs to know about the dead Internet simulator networks
export const DEAD_INTERNET_EDITOR_PROFILE = {
  propertyFields: DEAD_INTERNET_PROPERTY_FIELDS,
  normalizeTopology: (rawDefinition) => DEAD_INTERNET_TOPOLOGY_PROFILE.normalize(rawDefinition),
  validate: (definition, simulationSettings) =>
    validateTopology(definition, simulationSettings.populationByClass, simulationSettings.trafficProfile),
  fetchPresetSummaries: fetchTopologySummaries,
  fetchPreset: fetchTopology
};
