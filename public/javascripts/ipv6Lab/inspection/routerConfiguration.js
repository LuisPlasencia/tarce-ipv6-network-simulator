import { getSlicePlanView } from '../catalog/slicePlan.js';
import { computeGuaranteedRates } from '../engine/sliceReservation.js';
import { formatMbps } from '../ui/labFormat.js';
import { tr } from '../../i18n/language.js';

function describeRouterLinks(router, definition) {
  const nodesById = new Map(definition.nodes.map((node) => [node.id, node]));
  return definition.links
    .filter((link) => link.source === router.id || link.target === router.id)
    .map((link) => ({ link, neighbor: nodesById.get(link.source === router.id ? link.target : link.source) }))
    .filter(({ neighbor }) => neighbor && neighbor.type !== 'cloud');
}

function className(slice) {
  return `slice-${slice.id}`;
}

// Vendor-neutral, MQC-like configuration that someone would type on every router when there is no controller
function buildManualConfiguration(router, definition, settings, slices, isHopByHopEnabled) {
  const lines = [tr(`! ${router.label} · política de slices escrita a mano (sintaxis orientativa)`, `! ${router.label} · slice policy written by hand (indicative syntax)`)];
  if (settings.slicingMode === 'none') {
    return [...lines, tr('! Sin política: todo el tráfico comparte una única cola FIFO por interfaz.', '! No policy: all traffic shares a single FIFO queue per interface.')];
  }
  for (const slice of slices) {
    lines.push(`class-map ${className(slice)}`);
    lines.push(`  match dscp ${slice.dscpName.toLowerCase()} (${slice.dscp})`);
    if (isHopByHopEnabled) {
      lines.push(`  match ipv6 hop-by-hop slice-id sst ${slice.sst} sd ${slice.sliceDifferentiator}`);
    }
  }
  lines.push('policy-map SLICES');
  for (const slice of slices) {
    lines.push(`  class ${className(slice)}`);
    lines.push(`    priority level ${slice.priorityRank}`);
    if (settings.slicingMode === 'slicing') {
      lines.push(`    bandwidth percent ${settings.sliceSharePercent[slice.id] ?? 0}`);
    }
  }
  for (const { link, neighbor } of describeRouterLinks(router, definition)) {
    lines.push(tr(`interface ${link.id}  ! hacia ${neighbor.label}, ${formatMbps(link.bandwidthMbps)}`, `interface ${link.id}  ! towards ${neighbor.label}, ${formatMbps(link.bandwidthMbps)}`));
    lines.push('  service-policy output SLICES');
    if (settings.slicingMode === 'slicing') {
      const guaranteed = computeGuaranteedRates(link.bandwidthMbps, settings.sliceSharePercent, slices);
      lines.push(tr(`  ! reserva: ${slices.map((slice) => `${slice.label} ${formatMbps(guaranteed[slice.id])}`).join(' · ')}`, `  ! reserved: ${slices.map((slice) => `${slice.label} ${formatMbps(guaranteed[slice.id])}`).join(' · ')}`));
    }
  }
  return lines;
}

// What the SDN controller installs instead: OpenFlow 1.3 flow entries, queues and meters
function buildControllerConfiguration(router, definition, settings, slices) {
  const lines = [tr(`# ${router.label} · tablas OpenFlow instaladas por el controlador SDN (vía FLOW_MOD y METER_MOD)`, `# ${router.label} · OpenFlow tables installed by the SDN controller (via FLOW_MOD and METER_MOD)`)];
  if (settings.slicingMode === 'none') {
    return [...lines, tr('table=0, priority=0, ipv6 actions=normal   # una sola cola', 'table=0, priority=0, ipv6 actions=normal   # a single queue')];
  }
  for (const slice of slices) {
    const meter = settings.slicingMode === 'slicing' ? `meter:${slice.priorityRank},` : '';
    lines.push(`table=0, priority=${100 - slice.priorityRank}, ipv6, ip_dscp=${slice.dscp} actions=${meter}set_queue:${slice.priorityRank},goto_table:1   # ${slice.label}`);
  }
  if (settings.slicingMode === 'slicing') {
    const fastestLink = describeRouterLinks(router, definition).reduce((best, entry) => (!best || entry.link.bandwidthMbps > best.link.bandwidthMbps ? entry : best), null);
    if (fastestLink) {
      const guaranteed = computeGuaranteedRates(fastestLink.link.bandwidthMbps, settings.sliceSharePercent, slices);
      for (const slice of slices) {
        lines.push(tr(`meter=${slice.priorityRank}, kbps, band=type:dscp_remark,rate=${Math.round(guaranteed[slice.id] * 1000)}   # ${slice.label} en ${fastestLink.link.id}`, `meter=${slice.priorityRank}, kbps, band=type:dscp_remark,rate=${Math.round(guaranteed[slice.id] * 1000)}   # ${slice.label} on ${fastestLink.link.id}`));
      }
    }
  }
  lines.push(tr('table=1, priority=0 actions=output:<siguiente salto según la ruta>', 'table=1, priority=0 actions=output:<next hop along the route>'));
  return lines;
}

export function buildRouterConfiguration({ router, definition, settings, isControllerManaged }) {
  const slices = getSlicePlanView(settings.slicePlan).slices;
  return isControllerManaged
    ? buildControllerConfiguration(router, definition, settings, slices)
    : buildManualConfiguration(router, definition, settings, slices, settings.hopByHopSliceOption);
}
