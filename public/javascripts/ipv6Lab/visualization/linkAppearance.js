const UTILIZATION_COLORS = [
  { below: 0.5, color: '#2E9E5B' },
  { below: 0.8, color: '#C98A12' },
  { below: 1, color: '#E4572E' },
  { below: Infinity, color: '#A11D1D' }
];
const DOWN_LINK_COLOR = '#B0B8C1';
const BASE_WIDTH_PX = 2;
const EXTRA_WIDTH_AT_FULL_LOAD_PX = 6;
const MAXIMUM_DRAWN_UTILIZATION = 1.2;

export function getUtilizationColor(utilization) {
  return UTILIZATION_COLORS.find((step) => utilization < step.below).color;
}

// Colour by utilisation (green, amber, red, dark red when overloaded); width grows with load
export function computeLinkAppearance(linkSnapshots) {
  return Object.fromEntries(
    Object.entries(linkSnapshots).map(([linkId, link]) => {
      if (!link.isUp) {
        return [linkId, { width: BASE_WIDTH_PX, color: DOWN_LINK_COLOR, lineStyle: 'dashed' }];
      }
      const drawnUtilization = Math.min(link.utilization, MAXIMUM_DRAWN_UTILIZATION);
      return [
        linkId,
        {
          width: BASE_WIDTH_PX + (EXTRA_WIDTH_AT_FULL_LOAD_PX * drawnUtilization) / MAXIMUM_DRAWN_UTILIZATION,
          color: getUtilizationColor(link.utilization)
        }
      ];
    })
  );
}
