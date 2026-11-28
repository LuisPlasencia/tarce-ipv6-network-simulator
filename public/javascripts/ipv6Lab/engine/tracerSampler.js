import { TRAFFIC_TYPE_BY_ID } from '../catalog/trafficTypes.js';

const TRACERS_PER_STEP = 3;

// A few visible "tracer" packets per step represent the fluid flows; flows are chosen with probability
// proportional to the square root of their demand so that small slices remain visible next to video
export function sampleTracerPackets(flows, random) {
  const candidates = flows.filter((flow) => flow.path && flow.demandMbps > 0);
  const weights = candidates.map((flow) => Math.sqrt(flow.demandMbps));
  const totalWeight = weights.reduce((total, weight) => total + weight, 0);
  const tracers = [];
  for (let tracerIndex = 0; tracerIndex < TRACERS_PER_STEP && totalWeight > 0; tracerIndex++) {
    let threshold = random.next() * totalWeight;
    const flow = candidates.find((candidate, candidateIndex) => (threshold -= weights[candidateIndex]) <= 0) || candidates[candidates.length - 1];
    const trafficType = TRAFFIC_TYPE_BY_ID[flow.trafficTypeId];
    const isDownstream = trafficType.direction === 'downstream' || (trafficType.direction === 'both' && random.chance(0.5));
    const nodePath = isDownstream ? [...flow.path.nodeIds].reverse() : [...flow.path.nodeIds];
    const hopDelaysMs = flow.hopLatenciesMs.slice(1);
    tracers.push({
      kind: 'user',
      flowId: flow.id,
      sliceId: flow.sliceId,
      trafficTypeId: flow.trafficTypeId,
      nodePath,
      hopDelaysMs: isDownstream ? [...hopDelaysMs].reverse() : hopDelaysMs,
      dropped: random.chance(flow.lossRatio)
    });
  }
  return tracers;
}
