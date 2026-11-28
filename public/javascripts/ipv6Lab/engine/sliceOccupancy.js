import { SLICES } from '../catalog/sliceCatalog.js';

// What each slice reserves and actually uses on a resource; borrowed is what it carries above its reservation
export function computeSliceOccupancy(bySlice, guaranteedMbpsBySlice) {
  return Object.fromEntries(
    SLICES.map((slice) => {
      const result = bySlice[slice.id];
      const demandMbps = result ? result.demandMbps : 0;
      const carriedMbps = result ? result.demandMbps * (1 - result.lossRatio) : 0;
      const guaranteedMbps = guaranteedMbpsBySlice ? guaranteedMbpsBySlice[slice.id] : null;
      return [
        slice.id,
        {
          demandMbps,
          carriedMbps,
          lostMbps: demandMbps - carriedMbps,
          guaranteedMbps,
          borrowedMbps: guaranteedMbps === null ? 0 : Math.max(0, carriedMbps - guaranteedMbps),
          unusedReservedMbps: guaranteedMbps === null ? 0 : Math.max(0, guaranteedMbps - carriedMbps),
          queueDelayMs: result ? result.queueDelayMs : 0
        }
      ];
    })
  );
}
