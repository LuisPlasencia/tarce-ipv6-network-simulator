// Capacity each slice is guaranteed on a resource, proportional to its configured share
export function computeGuaranteedRates(capacityMbps, sharePercentBySlice, slices) {
  const totalShare = slices.reduce((total, slice) => total + Math.max(0, sharePercentBySlice[slice.id] || 0), 0) || 1;
  return Object.fromEntries(
    slices.map((slice) => [slice.id, (capacityMbps * Math.max(0, sharePercentBySlice[slice.id] || 0)) / totalShare])
  );
}
