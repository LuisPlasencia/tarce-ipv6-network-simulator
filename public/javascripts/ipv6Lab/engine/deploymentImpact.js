export const IMPACT_KINDS = { FORWARDED_TRAFFIC: 'forwarded-traffic', ACCESS_LATENCY: 'access-latency' };

const TRAFFIC_TYPE_BY_IMAGE = { 'video-cache': 'video', 'iot-gateway': 'iot' };

// Traffic of one type that a router sends on towards its destination, after what its own apps take away
export function measureForwardedMbps(trafficState, trafficTypeId, routerId) {
  return trafficState.flows
    .filter((flow) => flow.trafficTypeId === trafficTypeId && flow.path && flow.path.nodeIds.includes(routerId))
    .reduce((total, flow) => total + flow.demandMbps * (flow.linkDemandFactors[flow.path.nodeIds.indexOf(routerId)] ?? 1), 0);
}

// Mean latency of the sessions of a 5G access that ask for an edge UPF
export function measureEdgeSessionLatencyMs(trafficState, access) {
  const flows = trafficState.flows.filter(
    (flow) => flow.accessId === access.id && flow.latencyMs !== null && access.fiveG.upfPlacementBySlice[flow.sliceId] === 'edge'
  );
  const demandMbps = flows.reduce((total, flow) => total + flow.demandMbps, 0);
  return demandMbps > 0 ? flows.reduce((total, flow) => total + flow.latencyMs * flow.demandMbps, 0) / demandMbps : null;
}

// The one number that shows what a container is for on its router; null when no traffic there would use it
export function measureDeploymentImpact({ imageId, nodeId, trafficState, networkModel }) {
  const trafficTypeId = TRAFFIC_TYPE_BY_IMAGE[imageId];
  if (trafficTypeId) {
    const forwardedMbps = measureForwardedMbps(trafficState, trafficTypeId, nodeId);
    return forwardedMbps > 0 ? { kind: IMPACT_KINDS.FORWARDED_TRAFFIC, trafficTypeId, value: forwardedMbps } : null;
  }
  const access = networkModel.accessNetworks.find((node) => node.fiveG && networkModel.getEdgeRouterId(node.id) === nodeId);
  const latencyMs = access ? measureEdgeSessionLatencyMs(trafficState, access) : null;
  return latencyMs === null ? null : { kind: IMPACT_KINDS.ACCESS_LATENCY, accessId: access.id, value: latencyMs };
}
