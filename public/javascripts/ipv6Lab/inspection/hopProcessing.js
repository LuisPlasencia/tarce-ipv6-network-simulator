import { getSlicePlanView } from '../catalog/slicePlan.js';
import { TRAFFIC_TYPE_BY_ID } from '../catalog/trafficTypes.js';
import { toTrafficClass } from '../catalog/sliceCatalog.js';
import { buildAddressInPrefix } from '../addressing/ipv6Addressing.js';
import { formatMs } from '../ui/labFormat.js';

const INITIAL_HOP_LIMIT = 64;
const SERVER_INTERFACE_IDENTIFIER = 0x1;
const NEXT_HEADER_BY_TRANSPORT = { UDP: 17, TCP: 6 };

function describeQueue(settings, slice, sharePercent) {
  if (settings.slicingMode === 'none') {
    return 'Lo pone en la única cola FIFO de la interfaz de salida: compite con todo el tráfico.';
  }
  if (settings.slicingMode === 'diffserv') {
    return `Lo pone en la cola de prioridad ${slice.priorityRank} de su slice: sale antes que las slices de menos prioridad, sin capacidad reservada.`;
  }
  return `Lo pone en la cola de ${slice.label}, que tiene un ${sharePercent} % de la capacidad reservado (y puede usar lo que otras no usen).`;
}

// What the router at the end of a hop does with the packet, step by step, as the lesson explains it
export function describeHopProcessing({ flow, hop, nodesById, settings, linkSnapshot }) {
  if (hop.kind !== 'link') {
    return {
      title: hop.kind === 'radio' ? 'Radio 5G' : hop.kind === 'n3' ? 'Túnel N3 (GTP-U)' : 'Red de acceso',
      linkText: '',
      steps: [
        hop.kind === 'n3'
          ? 'La estación base mete el paquete IPv6 del usuario dentro de otro paquete IPv6/UDP/GTP-U hacia el UPF: el paquete interior no cambia.'
          : 'El terminal entrega el paquete a su red de acceso, que lo marca en su capa de enlace según la slice.'
      ]
    };
  }
  const planView = getSlicePlanView(settings.slicePlan);
  const slice = planView.getSlice(flow.sliceId);
  const trafficType = TRAFFIC_TYPE_BY_ID[flow.trafficTypeId];
  const fromNode = nodesById.get(flow.nodeIds[hop.linkIndex]);
  const toNode = nodesById.get(flow.nodeIds[hop.linkIndex + 1]);
  const destinationNode = nodesById.get(flow.nodeIds[flow.nodeIds.length - 1]);
  const destinationAddress = buildAddressInPrefix(destinationNode.prefix, SERVER_INTERFACE_IDENTIFIER);
  const hopLatencyMs = flow.hopLatenciesMs[hop.linkIndex + 1];
  const linkText = linkSnapshot
    ? `Enlace ${fromNode.label} → ${toNode.label}: ${formatMs(hopLatencyMs)} entre propagación y cola; utilización ${Math.round(linkSnapshot.utilization * 100)} %.`
    : '';
  if (toNode.type !== 'router') {
    return {
      title: `Llega a ${toNode.label}`,
      linkText,
      steps: [
        `El destino ${destinationAddress} es suyo: no reenvía, entrega el contenido a ${trafficType.transport.name} sobre ${trafficType.transport.layer4} (puerto ${trafficType.transport.port}).`,
        `Ha cruzado ${hop.linkIndex} router(s): llega con Hop Limit ${INITIAL_HOP_LIMIT - hop.linkIndex}.`
      ]
    };
  }
  const hopLimitIn = INITIAL_HOP_LIMIT - hop.linkIndex;
  const nextNode = nodesById.get(flow.nodeIds[hop.linkIndex + 2]);
  const trafficClass = `0x${toTrafficClass(slice.dscp).toString(16).padStart(2, '0')}`;
  const steps = [
    `Recibe la trama por la interfaz que le une a ${fromNode.label}; el EtherType 0x86DD indica que lleva IPv6.`,
    `Hop Limit = ${hopLimitIn}: es mayor que 1, así que lo baja a ${hopLimitIn - 1} (si llegara a 0, descartaría el paquete y avisaría con ICMPv6 Time Exceeded).`
  ];
  if (settings.hopByHopSliceOption) {
    steps.push(
      `Next Header = 0: hay cabecera Hop-by-Hop, la única que deben examinar los routers del camino. Su opción de slice dice SST ${slice.sst} · SD ${slice.sliceDifferentiator} → ${slice.label}.`
    );
  } else {
    steps.push(
      `Next Header = ${NEXT_HEADER_BY_TRANSPORT[trafficType.transport.layer4]} (${trafficType.transport.layer4}): no hay cabeceras de extensión. Para saber la clase solo puede mirar el Traffic Class ${trafficClass} (DSCP ${slice.dscpName}).`
    );
  }
  steps.push(describeQueue(settings, slice, settings.sliceSharePercent[slice.id] ?? 0));
  if (flow.algorithmId === 'flexAlgoLatency') {
    steps.push('Lee la SRH (Segment Routing): el siguiente segmento ya marca por dónde seguir, la ruta de mínima latencia de Flex-Algo 128.');
  }
  steps.push(
    nextNode
      ? `Busca ${destinationAddress} en su tabla de rutas: el prefijo más largo que coincide es ${destinationNode.prefix}, con siguiente salto ${nextNode.label}. Lo envía por ese enlace.`
      : 'No tiene ruta hacia el destino: descartaría el paquete y avisaría con ICMPv6 Destination Unreachable.'
  );
  return { title: `Qué hace ${toNode.label}`, linkText, steps };
}
