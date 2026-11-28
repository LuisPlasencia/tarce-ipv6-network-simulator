// Client for a server folder of example topologies exposed under the given API path
export function createTopologyRepository(apiBasePath) {
  return {
    async fetchTopology(topologyName) {
      const response = await fetch(`${apiBasePath}/${encodeURIComponent(topologyName)}`);
      if (!response.ok) {
        throw new Error(`Could not load topology "${topologyName}" (HTTP ${response.status})`);
      }
      return response.json();
    },

    async fetchSummaries() {
      const response = await fetch(apiBasePath);
      if (!response.ok) {
        throw new Error(`Could not list topologies (HTTP ${response.status})`);
      }
      return response.json();
    }
  };
}

const DEAD_INTERNET_TOPOLOGIES = createTopologyRepository('/api/topologies');

export const fetchTopology = DEAD_INTERNET_TOPOLOGIES.fetchTopology;
export const fetchTopologySummaries = DEAD_INTERNET_TOPOLOGIES.fetchSummaries;
