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
function computeAccessLatencyMs(accessNode, technology, slice, slicingMode, isEdgeUpfRunning) {
  const usesMiniSlots = accessNode.accessTechnology === '5g' && Boolean(slice && slice.isLowLatency) && slicingMode === 'slicing';
  let latencyMs = usesMiniSlots ? technology.urllcRadioLatencyMs : technology.baseLatencyMs;
  if (accessNode.fiveG) {
    const wantsEdgeUpf = Boolean(slice) && accessNode.fiveG.upfPlacementBySlice[slice.id] === 'edge';
    latencyMs += accessNode.fiveG.transportLatencyMs;
    latencyMs += wantsEdgeUpf && isEdgeUpfRunning ? EDGE_UPF_PROCESSING_MS : accessNode.fiveG.centralUpfLatencyMs;
  }
  return latencyMs;
}

// In 5G the radio shares come from the PRB split of the RAN; slices the RAN does not list use their core share
function selectAccessShares(accessNode, settings, slicePlanView) {
  if (!accessNode.fiveG) {
    return settings.sliceSharePercent;
  }
  return Object.fromEntries(
    slicePlanView.slices.map((slice) => [slice.id, accessNode.fiveG.prbSharePercentBySlice[slice.id] ?? settings.sliceSharePercent[slice.id] ?? 0])
  );
}

export function evaluateAccessSegment({ accessNode, demandBySlice, settings, slicePlanView, isEdgeUpfRunning }) {
  const technology = ACCESS_TECHNOLOGIES[accessNode.accessTechnology];
  const discipline = selectAccessDiscipline(technology, settings.slicingMode);
  const resource = evaluateSharedResource({
    capacityMbps: accessNode.capacityMbps * (technology.contentionEfficiency || 1),
    demandBySlice,
    discipline,
    sharePercentBySlice: selectAccessShares(accessNode, settings, slicePlanView),
    bufferMs: ACCESS_BUFFER_MS,
    slicePlanView
  });
  const accessLatencyMsBySlice = Object.fromEntries(
    Object.keys(demandBySlice).map((sliceId) => [
      sliceId,
      computeAccessLatencyMs(accessNode, technology, slicePlanView.getSlice(sliceId), settings.slicingMode, isEdgeUpfRunning)
    ])
  );
  const effectiveUpfPlacementBySlice = accessNode.fiveG
    ? Object.fromEntries(
        slicePlanView.slices.map((slice) => [
          slice.id,
          accessNode.fiveG.upfPlacementBySlice[slice.id] === 'edge' && isEdgeUpfRunning ? 'edge' : 'central'
        ])
      )
    : null;
  return { ...resource, technologyId: accessNode.accessTechnology, accessLatencyMsBySlice, effectiveUpfPlacementBySlice };
}
