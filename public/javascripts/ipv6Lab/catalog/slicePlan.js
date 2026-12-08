import { SLICES, createDefaultSliceShares, hasServiceLevelAgreement } from './sliceCatalog.js';
import { TRAFFIC_TYPES } from './trafficTypes.js';
import { tr } from '../../i18n/language.js';

export const MAXIMUM_SLICES = 8;
export const CUSTOM_SLICE_COLORS = ['#F4A261', '#2B6CB0', '#C2185B', '#6D8B3C', '#8D6E63', '#00838F', '#5C6BC0', '#AD1457'];
// SST values standardised in 3GPP TS 23.501; 128-255 are left to each operator
export const STANDARD_SLICE_SERVICE_TYPES = {
  1: 'eMBB',
  2: 'URLLC',
  3: tr('MIoT (IoT masivo)', 'MIoT (massive IoT)'),
  4: 'V2X',
  5: 'HMTC',
  6: 'HDLLC'
};
export const OPERATOR_SPECIFIC_SST_MINIMUM = 128;

// A slice plan is the configurable list of slices plus the slice each traffic type is assigned to;
// the order of the list is the strict-priority order used by DiffServ
export function createDefaultSlicePlan() {
  return {
    slices: SLICES.map((slice) => ({ ...slice })),
    sliceIdByTrafficType: Object.fromEntries(TRAFFIC_TYPES.map((trafficType) => [trafficType.id, trafficType.sliceId]))
  };
}

const DEFAULT_SLICE_PLAN = createDefaultSlicePlan();
const planViewCache = new WeakMap();

function buildPlanView(slicePlan) {
  const slices = slicePlan.slices.map((slice, sliceIndex) => ({ ...slice, priorityRank: sliceIndex + 1 }));
  const sliceById = Object.fromEntries(slices.map((slice) => [slice.id, slice]));
  return {
    slices,
    sliceById,
    slicesByPriority: slices,
    slicesWithAgreement: slices.filter(hasServiceLevelAgreement),
    packetBytesBySlice: Object.fromEntries(
      slices.map((slice) => {
        const trafficTypes = TRAFFIC_TYPES.filter((trafficType) => slicePlan.sliceIdByTrafficType[trafficType.id] === slice.id);
        const averageBytes = trafficTypes.reduce((total, trafficType) => total + trafficType.packetBytes, 0) / (trafficTypes.length || 1);
        return [slice.id, trafficTypes.length ? averageBytes : 1000];
      })
    ),
    getSlice: (sliceId) => sliceById[sliceId] || null,
    getTrafficSliceId: (trafficTypeId) => slicePlan.sliceIdByTrafficType[trafficTypeId],
    getTrafficTypes: (sliceId) => TRAFFIC_TYPES.filter((trafficType) => slicePlan.sliceIdByTrafficType[trafficType.id] === sliceId)
  };
}

// Read-only helpers over a plan; plans are replaced as a whole, never mutated, so the cache is keyed by object
export function getSlicePlanView(slicePlan) {
  const plan = slicePlan || DEFAULT_SLICE_PLAN;
  if (!planViewCache.has(plan)) {
    planViewCache.set(plan, buildPlanView(plan));
  }
  return planViewCache.get(plan);
}

// Keeps the shares in step with the plan: new slices get their default share, removed slices disappear
export function alignSharesWithPlan(sharePercentBySlice, slicePlan) {
  const defaultShares = createDefaultSliceShares(slicePlan.slices);
  return Object.fromEntries(
    slicePlan.slices.map((slice) => [slice.id, sharePercentBySlice[slice.id] ?? defaultShares[slice.id]])
  );
}

// Link-layer class of a slice inside an access network; custom slices fall back to a class derived from their DSCP
export function describeLinkLayerMarking(technology, slice) {
  const standardMarking = technology.sliceMarkingByLinkLayer[slice.id];
  return standardMarking || tr(`${technology.linkLayer}: clase ${slice.dscp >> 3} derivada del DSCP ${slice.dscp}`, `${technology.linkLayer}: class ${slice.dscp >> 3} derived from DSCP ${slice.dscp}`);
}

export function createSliceIdentifier(label, existingIds) {
  const base =
    label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'slice';
  let candidate = base;
  for (let suffix = 2; existingIds.has(candidate); suffix++) {
    candidate = `${base}-${suffix}`;
  }
  return candidate;
}
