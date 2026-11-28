import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { QUEUE_DISCIPLINES, evaluateSharedResource } from './queueModel.js';

const ACCESS_BUFFER_MS = 60;
const EDGE_UPF_PROCESSING_MS = 0.5;

// Queue discipline of an access network: what the slicing mode asks for, limited by what the technology can isolate
export function selectAccessDiscipline(technology, slicingMode) {
  if (slicingMode === 'none') {
    return QUEUE_DISCIPLINES.FIFO;
  }
  if (slicingMode === 'diffserv' || technology.isolation !== 'reservation') {
    return QUEUE_DISCIPLINES.PRIORITY;
  }
  return QUEUE_DISCIPLINES.RESERVATION;
}

// Latency added inside the access network before the edge router, per slice
function computeAccessLatencyMs(accessNode, technology, sliceId, slicingMode, isEdgeUpfRunning) {
  const usesMiniSlots = accessNode.accessTechnology === '5g' && sliceId === 'urllc' && slicingMode === 'slicing';
  let latencyMs = usesMiniSlots ? technology.urllcRadioLatencyMs : technology.baseLatencyMs;
  if (accessNode.fiveG) {
    const wantsEdgeUpf = accessNode.fiveG.upfPlacementBySlice[sliceId] === 'edge';
    latencyMs += accessNode.fiveG.transportLatencyMs;
    latencyMs += wantsEdgeUpf && isEdgeUpfRunning ? EDGE_UPF_PROCESSING_MS : accessNode.fiveG.centralUpfLatencyMs;
  }
  return latencyMs;
}

export function evaluateAccessSegment({ accessNode, demandBySlice, settings, isEdgeUpfRunning }) {
  const technology = ACCESS_TECHNOLOGIES[accessNode.accessTechnology];
  const discipline = selectAccessDiscipline(technology, settings.slicingMode);
  const sharePercentBySlice = accessNode.fiveG ? accessNode.fiveG.prbSharePercentBySlice : settings.sliceSharePercent;
  const resource = evaluateSharedResource({
    capacityMbps: accessNode.capacityMbps * (technology.contentionEfficiency || 1),
    demandBySlice,
    discipline,
    sharePercentBySlice,
    bufferMs: ACCESS_BUFFER_MS
  });
  const accessLatencyMsBySlice = Object.fromEntries(
    Object.keys(demandBySlice).map((sliceId) => [
      sliceId,
      computeAccessLatencyMs(accessNode, technology, sliceId, settings.slicingMode, isEdgeUpfRunning)
    ])
  );
  const effectiveUpfPlacementBySlice = accessNode.fiveG
    ? Object.fromEntries(
        Object.entries(accessNode.fiveG.upfPlacementBySlice).map(([sliceId, placement]) => [
          sliceId,
          placement === 'edge' && isEdgeUpfRunning ? 'edge' : 'central'
        ])
      )
    : null;
  return { ...resource, technologyId: accessNode.accessTechnology, accessLatencyMsBySlice, effectiveUpfPlacementBySlice };
}
