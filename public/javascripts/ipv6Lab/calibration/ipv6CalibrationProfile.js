import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';

const RADIO_TECHNOLOGIES = new Set(['5g', 'wifi']);
const MOBILE_NETWORK_TECHNOLOGIES = new Set(['5g']);
const MAXIMUM_MESSAGING_BOOST = 5;

function readShareOrNull(section, readShare) {
  return section && section.status === 'ok' ? readShare(section.shares) : null;
}

// Each input is optional: Ericsson data is local, Radar needs the server token
export function buildIpv6CalibrationProfile({ overview, mobileVideoByteShare, sourceDescription }) {
  const sections = overview ? overview.sections : {};
  const automatedRequestShare = readShareOrNull(sections.humanVsBot, ({ human, bot }) => (human + bot > 0 ? bot / (human + bot) : null));
  const humanMobileShare = readShareOrNull(sections.devicesByClass, (shares) => {
    const { mobile = 0, desktop = 0 } = shares.human;
    return mobile + desktop > 0 ? mobile / (mobile + desktop) : null;
  });
  const inputs = { mobileVideoByteShare, automatedRequestShare, humanMobileShare };
  if (Object.values(inputs).every((value) => value === null || value === undefined)) {
    return null;
  }
  return { createdAt: new Date().toISOString(), sourceDescription, inputs };
}

function sumValues(valuesById) {
  return Object.values(valuesById).reduce((total, value) => total + value, 0);
}

// Moves demand between radio and wired accesses so that radio carries the measured mobile share of the total
function computeAccessTotals(accessNodes, humanMobileShare) {
  const totalByAccessId = Object.fromEntries(accessNodes.map((node) => [node.id, sumValues(node.demandMbpsByType)]));
  const radioIds = accessNodes.filter((node) => RADIO_TECHNOLOGIES.has(node.accessTechnology)).map((node) => node.id);
  const wiredIds = accessNodes.filter((node) => !RADIO_TECHNOLOGIES.has(node.accessTechnology)).map((node) => node.id);
  if (humanMobileShare === null || radioIds.length === 0 || wiredIds.length === 0) {
    return totalByAccessId;
  }
  const grandTotal = sumValues(totalByAccessId);
  const radioTotal = radioIds.reduce((total, accessId) => total + totalByAccessId[accessId], 0);
  const wiredTotal = grandTotal - radioTotal;
  if (radioTotal === 0 || wiredTotal === 0) {
    return totalByAccessId;
  }
  for (const accessId of radioIds) {
    totalByAccessId[accessId] *= (humanMobileShare * grandTotal) / radioTotal;
  }
  for (const accessId of wiredIds) {
    totalByAccessId[accessId] *= ((1 - humanMobileShare) * grandTotal) / wiredTotal;
  }
  return totalByAccessId;
}

function distributeAccessDemand(accessNode, accessTotalMbps, inputs) {
  const weightByType = { ...accessNode.demandMbpsByType };
  if (inputs.automatedRequestShare !== null) {
    // Bots and AI agents mostly add JSON/text requests on top of the human ones
    weightByType.messaging *= Math.min(MAXIMUM_MESSAGING_BOOST, 1 / (1 - inputs.automatedRequestShare));
  }
  const demandByType = {};
  const fixedVideoShare =
    MOBILE_NETWORK_TECHNOLOGIES.has(accessNode.accessTechnology) && Number.isFinite(inputs.mobileVideoByteShare)
      ? inputs.mobileVideoByteShare
      : null;
  if (fixedVideoShare !== null) {
    const otherWeight = sumValues(weightByType) - weightByType.video;
    demandByType.video = fixedVideoShare * accessTotalMbps;
    for (const trafficType of TRAFFIC_TYPES.filter((type) => type.id !== 'video')) {
      const fraction = otherWeight > 0 ? weightByType[trafficType.id] / otherWeight : 1 / (TRAFFIC_TYPES.length - 1);
      demandByType[trafficType.id] = (1 - fixedVideoShare) * accessTotalMbps * fraction;
    }
  } else {
    const totalWeight = sumValues(weightByType);
    for (const trafficType of TRAFFIC_TYPES) {
      demandByType[trafficType.id] = totalWeight > 0 ? (accessTotalMbps * weightByType[trafficType.id]) / totalWeight : 0;
    }
  }
  return Object.fromEntries(Object.entries(demandByType).map(([typeId, demand]) => [typeId, Math.round(demand)]));
}

// Keeps the total offered traffic of the network and changes only how it is split
export function computeCalibratedDemands(accessNodes, inputs) {
  const totalByAccessId = computeAccessTotals(accessNodes, inputs.humanMobileShare ?? null);
  const normalizedInputs = {
    mobileVideoByteShare: inputs.mobileVideoByteShare ?? null,
    automatedRequestShare: inputs.automatedRequestShare ?? null
  };
  return Object.fromEntries(
    accessNodes.map((node) => [node.id, distributeAccessDemand(node, totalByAccessId[node.id], normalizedInputs)])
  );
}

export function applyIpv6Calibration(topologyDocument, calibrationProfile) {
  const accessNodes = topologyDocument.definition.nodes.filter((node) => node.type === 'access');
  const demandsByAccessId = computeCalibratedDemands(accessNodes, calibrationProfile.inputs);
  for (const [accessId, demandMbpsByType] of Object.entries(demandsByAccessId)) {
    topologyDocument.updateNode(accessId, { demandMbpsByType });
  }
}
