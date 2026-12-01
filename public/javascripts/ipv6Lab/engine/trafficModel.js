import { hasServiceLevelAgreement } from '../catalog/sliceCatalog.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import { MICROSERVICES } from '../catalog/microserviceCatalog.js';
import { QUEUE_DISCIPLINES, evaluateSharedResource } from './queueModel.js';
import { evaluateAccessSegment } from './accessSegmentModel.js';

const CORE_BUFFER_MS = 30;
const NETWORK_APP_PROCESSING_MS = 0.3;
export const DISCIPLINE_BY_SLICING_MODE = {
  none: QUEUE_DISCIPLINES.FIFO,
  diffserv: QUEUE_DISCIPLINES.PRIORITY,
  slicing: QUEUE_DISCIPLINES.RESERVATION
};
// Network apps that change how much traffic continues past the router that runs them; each replica can only
// handle part of the traffic, so a busy app lets the rest pass untouched
const DEMAND_REDUCING_APPS = {
  video: {
    imageId: 'video-cache',
    computeRemainingFraction: (demandMbps, service) => {
      const servedMbps = Math.min(service.parameters.cacheHitRatio * demandMbps, service.capacityMbps);
      return demandMbps > 0 ? 1 - servedMbps / demandMbps : 1;
    }
  },
  iot: {
    imageId: 'iot-gateway',
    computeRemainingFraction: (demandMbps, service) => {
      const processedMbps = Math.min(demandMbps, service.capacityMbps);
      return demandMbps > 0 ? (processedMbps * service.parameters.aggregationRatio + (demandMbps - processedMbps)) / demandMbps : 1;
    }
  }
};

function addDemand(demandBySliceByResource, resourceId, sliceId, demandMbps) {
  if (!demandBySliceByResource.has(resourceId)) {
    demandBySliceByResource.set(resourceId, {});
  }
  const demandBySlice = demandBySliceByResource.get(resourceId);
  demandBySlice[sliceId] = (demandBySlice[sliceId] || 0) + demandMbps;
}

// First router of each flow's path that runs the app for its traffic type, and the demand every such app receives
function locateDemandReducingApps(flows, cluster) {
  const appDemandByKey = new Map();
  for (const flow of flows) {
    const reducingApp = DEMAND_REDUCING_APPS[flow.trafficTypeId];
    flow.appRouterIndex = -1;
    if (!reducingApp || !flow.path) {
      continue;
    }
    flow.appRouterIndex = flow.path.nodeIds.findIndex((nodeId) => cluster.getRunningService(reducingApp.imageId, nodeId));
    if (flow.appRouterIndex >= 0) {
      const key = `${reducingApp.imageId}@${flow.path.nodeIds[flow.appRouterIndex]}`;
      appDemandByKey.set(key, (appDemandByKey.get(key) || 0) + flow.demandMbps);
    }
  }
  return appDemandByKey;
}

// Demand factor of every link of the path: after a caching or aggregating app, less traffic goes on
function computeLinkDemandFactors(flow, cluster, appDemandByKey) {
  const factors = flow.path.links.map(() => 1);
  if (flow.appRouterIndex < 0) {
    return { factors, appRouterId: null };
  }
  const reducingApp = DEMAND_REDUCING_APPS[flow.trafficTypeId];
  const appRouterId = flow.path.nodeIds[flow.appRouterIndex];
  const service = cluster.getRunningService(reducingApp.imageId, appRouterId);
  const remainingFraction = reducingApp.computeRemainingFraction(appDemandByKey.get(`${reducingApp.imageId}@${appRouterId}`), service);
  for (let linkIndex = flow.appRouterIndex; linkIndex < factors.length; linkIndex++) {
    factors[linkIndex] = remainingFraction;
  }
  return { factors, appRouterId };
}

function buildFlows({ networkModel, pathPlanner, settings, slicePlanView }) {
  const flows = [];
  for (const accessNode of networkModel.accessNetworks) {
    for (const trafficType of TRAFFIC_TYPES) {
      const demandMbps = (accessNode.demandMbpsByType[trafficType.id] || 0) * settings.loadMultiplier;
      if (demandMbps <= 0) {
        continue;
      }
      const sliceId = slicePlanView.getTrafficSliceId(trafficType.id);
      const algorithmId = pathPlanner.selectAlgorithm(slicePlanView.getSlice(sliceId), settings);
      flows.push({
        id: `${accessNode.id}|${trafficType.id}`,
        accessId: accessNode.id,
        trafficTypeId: trafficType.id,
        sliceId,
        algorithmId,
        demandMbps,
        path: pathPlanner.findNearestDataNetworkPath(accessNode.id, algorithmId)
      });
    }
  }
  return flows;
}

function summarizeSlices(flows, slicePlanView) {
  return Object.fromEntries(
    slicePlanView.slices.map((slice) => {
      const sliceFlows = flows.filter((flow) => flow.sliceId === slice.id);
      const demandMbps = sliceFlows.reduce((total, flow) => total + flow.demandMbps, 0);
      const throughputMbps = sliceFlows.reduce((total, flow) => total + flow.throughputMbps, 0);
      const reachableFlows = sliceFlows.filter((flow) => flow.latencyMs !== null);
      const reachableDemand = reachableFlows.reduce((total, flow) => total + flow.demandMbps, 0);
      const latencyMs = reachableDemand > 0 ? reachableFlows.reduce((total, flow) => total + flow.latencyMs * flow.demandMbps, 0) / reachableDemand : null;
      const compliantDemand = sliceFlows.filter((flow) => flow.meetsServiceLevel).reduce((total, flow) => total + flow.demandMbps, 0);
      return [
        slice.id,
        {
          demandMbps,
          throughputMbps,
          latencyMs,
          lossPercent: demandMbps > 0 ? (100 * (demandMbps - throughputMbps)) / demandMbps : 0,
          compliancePercent: hasServiceLevelAgreement(slice) && demandMbps > 0 ? (100 * compliantDemand) / demandMbps : null
        }
      ];
    })
  );
}

// Fluid model: every flow loads each resource of its path; each resource is evaluated with the queue discipline
// of the current slicing mode, and flow latency and loss are the sum and combination along the path
export function computeTrafficState({ networkModel, pathPlanner, settings, cluster }) {
  const slicePlanView = getSlicePlanView(settings.slicePlan);
  const flows = buildFlows({ networkModel, pathPlanner, settings, slicePlanView });
  const demandBySliceByResource = new Map();
  const appDemandByKey = locateDemandReducingApps(flows, cluster);

  for (const flow of flows) {
    if (!flow.path) {
      continue;
    }
    addDemand(demandBySliceByResource, `access:${flow.accessId}`, flow.sliceId, flow.demandMbps);
    const { factors, appRouterId } = computeLinkDemandFactors(flow, cluster, appDemandByKey);
    flow.linkDemandFactors = factors;
    flow.appRouterId = appRouterId;
    flow.path.links.forEach((link, linkIndex) => addDemand(demandBySliceByResource, link.id, flow.sliceId, flow.demandMbps * factors[linkIndex]));
  }

  const accessResults = {};
  for (const accessNode of networkModel.accessNetworks) {
    const edgeRouterId = networkModel.getEdgeRouterId(accessNode.id);
    accessResults[accessNode.id] = evaluateAccessSegment({
      accessNode,
      demandBySlice: demandBySliceByResource.get(`access:${accessNode.id}`) || {},
      settings,
      slicePlanView,
      isEdgeUpfRunning: Boolean(edgeRouterId) && Boolean(cluster.getRunningService('upf-edge', edgeRouterId))
    });
  }

  const linkResults = {};
  for (const link of networkModel.getLinks()) {
    const isUp = networkModel.isLinkUp(link.id);
    const result = evaluateSharedResource({
      capacityMbps: link.bandwidthMbps,
      demandBySlice: isUp ? demandBySliceByResource.get(link.id) || {} : {},
      discipline: DISCIPLINE_BY_SLICING_MODE[settings.slicingMode],
      sharePercentBySlice: settings.sliceSharePercent,
      bufferMs: CORE_BUFFER_MS,
      slicePlanView
    });
    linkResults[link.id] = { ...result, isUp };
  }

  for (const flow of flows) {
    if (!flow.path) {
      Object.assign(flow, { latencyMs: null, lossRatio: 1, throughputMbps: 0, meetsServiceLevel: false });
      continue;
    }
    const accessResult = accessResults[flow.accessId];
    const accessSliceResult = accessResult.bySlice[flow.sliceId];
    let latencyMs = accessResult.accessLatencyMsBySlice[flow.sliceId] + accessSliceResult.queueDelayMs;
    let deliveredFraction = 1 - accessSliceResult.lossRatio;
    flow.hopLatenciesMs = [accessResult.accessLatencyMsBySlice[flow.sliceId] + accessSliceResult.queueDelayMs];
    for (const link of flow.path.links) {
      const sliceResult = linkResults[link.id].bySlice[flow.sliceId];
      const hopLatencyMs = link.latencyMs + sliceResult.queueDelayMs;
      flow.hopLatenciesMs.push(hopLatencyMs);
      latencyMs += hopLatencyMs;
      deliveredFraction *= (1 - sliceResult.lossRatio) * (1 - link.lossRate);
    }
    if (flow.appRouterId) {
      latencyMs += NETWORK_APP_PROCESSING_MS;
    }
    const slice = slicePlanView.getSlice(flow.sliceId);
    const lossRatio = 1 - deliveredFraction;
    Object.assign(flow, {
      latencyMs,
      lossRatio,
      throughputMbps: flow.demandMbps * deliveredFraction,
      meetsServiceLevel:
        !hasServiceLevelAgreement(slice) || (latencyMs <= slice.latencyTargetMs && lossRatio * 100 <= slice.lossTargetPercent)
    });
  }

  return { flows, accessResults, linkResults, slices: summarizeSlices(flows, slicePlanView) };
}
