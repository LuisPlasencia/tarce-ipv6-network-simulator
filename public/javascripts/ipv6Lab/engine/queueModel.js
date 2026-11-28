import { SLICES, SLICES_BY_PRIORITY } from '../catalog/sliceCatalog.js';
import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import { computeGuaranteedRates } from './sliceReservation.js';
import { computeSliceOccupancy } from './sliceOccupancy.js';

export const QUEUE_DISCIPLINES = { FIFO: 'fifo', PRIORITY: 'priority', RESERVATION: 'reservation' };

// Real traffic arrives in bursts (video segments, aggregated flows), not as a Poisson process:
// M/M/1 waiting times are multiplied by this factor so that queues build up before saturation, as in practice
const BURSTINESS_FACTOR = 25;
const SATURATION_THRESHOLD = 0.999;
const SPARE_DISTRIBUTION_ROUNDS = 4;

const PACKET_BYTES_BY_SLICE = Object.fromEntries(
  SLICES.map((slice) => {
    const trafficType = TRAFFIC_TYPES.find((candidate) => candidate.sliceId === slice.id);
    return [slice.id, trafficType ? trafficType.packetBytes : 1000];
  })
);

function serviceTimeMs(packetBytes, serviceRateMbps) {
  return ((packetBytes * 8) / (serviceRateMbps * 1e6)) * 1000;
}

function waitingTimeMs(packetBytes, serviceRateMbps, utilization, bufferMs) {
  if (serviceRateMbps <= 0 || utilization >= SATURATION_THRESHOLD) {
    return bufferMs;
  }
  return Math.min(bufferMs, (BURSTINESS_FACTOR * serviceTimeMs(packetBytes, serviceRateMbps) * utilization) / (1 - utilization));
}

function lossRatioFor(demandMbps, serviceRateMbps) {
  return demandMbps > serviceRateMbps && demandMbps > 0 ? 1 - serviceRateMbps / demandMbps : 0;
}

function evaluateFifo(capacityMbps, demandBySlice, bufferMs) {
  const totalDemand = Object.values(demandBySlice).reduce((total, demand) => total + demand, 0);
  const utilization = totalDemand / capacityMbps;
  const averagePacketBytes =
    totalDemand > 0
      ? Object.entries(demandBySlice).reduce((total, [sliceId, demand]) => total + demand * PACKET_BYTES_BY_SLICE[sliceId], 0) / totalDemand
      : 1000;
  const sharedDelayMs = waitingTimeMs(averagePacketBytes, capacityMbps, utilization, bufferMs);
  const sharedLoss = lossRatioFor(totalDemand, capacityMbps);
  return Object.fromEntries(
    Object.entries(demandBySlice).map(([sliceId, demand]) => [
      sliceId,
      { demandMbps: demand, serviceRateMbps: capacityMbps, queueDelayMs: sharedDelayMs, lossRatio: sharedLoss }
    ])
  );
}

// Non-preemptive strict priority approximation: each class waits for its own and higher-priority load
function evaluatePriority(capacityMbps, demandBySlice, bufferMs) {
  const results = {};
  let higherPriorityDemand = 0;
  for (const slice of SLICES_BY_PRIORITY) {
    const demand = demandBySlice[slice.id] || 0;
    const availableMbps = Math.max(0, capacityMbps - higherPriorityDemand);
    const previousUtilization = higherPriorityDemand / capacityMbps;
    const cumulativeUtilization = (higherPriorityDemand + demand) / capacityMbps;
    let queueDelayMs = bufferMs;
    if (cumulativeUtilization < SATURATION_THRESHOLD) {
      queueDelayMs = Math.min(
        bufferMs,
        (BURSTINESS_FACTOR * serviceTimeMs(PACKET_BYTES_BY_SLICE[slice.id], capacityMbps) * cumulativeUtilization) /
          ((1 - previousUtilization) * (1 - cumulativeUtilization))
      );
    }
    if (slice.id in demandBySlice) {
      results[slice.id] = { demandMbps: demand, serviceRateMbps: availableMbps, queueDelayMs, lossRatio: lossRatioFor(demand, availableMbps) };
    }
    higherPriorityDemand += Math.min(demand, availableMbps);
  }
  return results;
}

// Each slice is guaranteed its share; capacity reserved but unused is lent to slices that need more (work-conserving)
function evaluateReservation(capacityMbps, demandBySlice, sharePercentBySlice, bufferMs) {
  const guaranteedMbpsBySlice = computeGuaranteedRates(capacityMbps, sharePercentBySlice);
  const serviceRateBySlice = {};
  let spareMbps = 0;
  for (const slice of SLICES) {
    const guaranteedMbps = guaranteedMbpsBySlice[slice.id];
    const demand = demandBySlice[slice.id] || 0;
    serviceRateBySlice[slice.id] = guaranteedMbps;
    spareMbps += Math.max(0, guaranteedMbps - demand);
  }
  for (let round = 0; round < SPARE_DISTRIBUTION_ROUNDS && spareMbps > 1e-6; round++) {
    const needySlices = SLICES.filter((slice) => (demandBySlice[slice.id] || 0) > serviceRateBySlice[slice.id] + 1e-9);
    if (needySlices.length === 0) {
      break;
    }
    const needyShareTotal = needySlices.reduce((total, slice) => total + Math.max(1, sharePercentBySlice[slice.id] || 0), 0);
    let lentMbps = 0;
    for (const slice of needySlices) {
      const offerMbps = (spareMbps * Math.max(1, sharePercentBySlice[slice.id] || 0)) / needyShareTotal;
      const missingMbps = demandBySlice[slice.id] - serviceRateBySlice[slice.id];
      const grantedMbps = Math.min(offerMbps, missingMbps);
      serviceRateBySlice[slice.id] += grantedMbps;
      lentMbps += grantedMbps;
    }
    spareMbps -= lentMbps;
  }
  return Object.fromEntries(
    Object.entries(demandBySlice).map(([sliceId, demand]) => {
      const serviceRateMbps = serviceRateBySlice[sliceId];
      const utilization = serviceRateMbps > 0 ? demand / serviceRateMbps : Infinity;
      return [
        sliceId,
        {
          demandMbps: demand,
          serviceRateMbps,
          queueDelayMs: waitingTimeMs(PACKET_BYTES_BY_SLICE[sliceId], serviceRateMbps, utilization, bufferMs),
          lossRatio: lossRatioFor(demand, serviceRateMbps)
        }
      ];
    })
  );
}

export function evaluateSharedResource({ capacityMbps, demandBySlice, discipline, sharePercentBySlice, bufferMs }) {
  const totalDemand = Object.values(demandBySlice).reduce((total, demand) => total + demand, 0);
  let bySlice;
  if (discipline === QUEUE_DISCIPLINES.PRIORITY) {
    bySlice = evaluatePriority(capacityMbps, demandBySlice, bufferMs);
  } else if (discipline === QUEUE_DISCIPLINES.RESERVATION) {
    bySlice = evaluateReservation(capacityMbps, demandBySlice, sharePercentBySlice, bufferMs);
  } else {
    bySlice = evaluateFifo(capacityMbps, demandBySlice, bufferMs);
  }
  const carriedMbps = Object.values(bySlice).reduce((total, result) => total + result.demandMbps * (1 - result.lossRatio), 0);
  const guaranteedMbpsBySlice = discipline === QUEUE_DISCIPLINES.RESERVATION ? computeGuaranteedRates(capacityMbps, sharePercentBySlice) : null;
  return {
    capacityMbps,
    totalDemandMbps: totalDemand,
    carriedMbps,
    utilization: totalDemand / capacityMbps,
    discipline,
    bySlice,
    occupancyBySlice: computeSliceOccupancy(bySlice, guaranteedMbpsBySlice)
  };
}
