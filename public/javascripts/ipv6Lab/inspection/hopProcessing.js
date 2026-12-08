import { getSlicePlanView } from '../catalog/slicePlan.js';
import { TRAFFIC_TYPE_BY_ID } from '../catalog/trafficTypes.js';
import { toTrafficClass } from '../catalog/sliceCatalog.js';
import { buildAddressInPrefix } from '../addressing/ipv6Addressing.js';
import { formatMs } from '../ui/labFormat.js';
import { tr } from '../../i18n/language.js';

const INITIAL_HOP_LIMIT = 64;
const SERVER_INTERFACE_IDENTIFIER = 0x1;
const NEXT_HEADER_BY_TRANSPORT = { UDP: 17, TCP: 6 };

function describeQueue(settings, slice, sharePercent) {
  if (settings.slicingMode === 'none') {
    return tr('Lo pone en la única cola FIFO de la interfaz de salida: compite con todo el tráfico.', 'It puts it in the single FIFO queue of the output interface: it competes with all the traffic.');
  }
  if (settings.slicingMode === 'diffserv') {
    return tr(`Lo pone en la cola de prioridad ${slice.priorityRank} de su slice: sale antes que las slices de menos prioridad, sin capacidad reservada.`, `It puts it in its slice\'s priority ${slice.priorityRank} queue: it leaves before lower-priority slices, with no reserved capacity.`);
  }
  return tr(`Lo pone en la cola de ${slice.label}, que tiene un ${sharePercent} % de la capacidad reservado (y puede usar lo que otras no usen).`, `It puts it in the ${slice.label} queue, which has ${sharePercent} % of the capacity reserved (and can use what others do not).`);
}

// What the router at the end of a hop does with the packet, step by step, as the lesson explains it
export function describeHopProcessing({ flow, hop, nodesById, settings, linkSnapshot }) {
  if (hop.kind !== 'link') {
    return {
      title: hop.kind === 'radio' ? tr('Radio 5G', '5G radio') : hop.kind === 'n3' ? tr('Túnel N3 (GTP-U)', 'N3 tunnel (GTP-U)') : tr('Red de acceso', 'Access network'),
      linkText: '',
      steps: [
        hop.kind === 'n3'
          ? tr('La estación base mete el paquete IPv6 del usuario dentro de otro paquete IPv6/UDP/GTP-U hacia el UPF: el paquete interior no cambia.', 'The base station puts the user\'s IPv6 packet inside another IPv6/UDP/GTP-U packet towards the UPF: the inner packet does not change.')
          : tr('El terminal entrega el paquete a su red de acceso, que lo marca en su capa de enlace según la slice.', 'The terminal hands the packet to its access network, which marks it at its link layer according to the slice.')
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
    ? tr(`Enlace ${fromNode.label} → ${toNode.label}: ${formatMs(hopLatencyMs)} entre propagación y cola; utilización ${Math.round(linkSnapshot.utilization * 100)} %.`, `Link ${fromNode.label} → ${toNode.label}: ${formatMs(hopLatencyMs)} of propagation and queueing; utilisation ${Math.round(linkSnapshot.utilization * 100)} %.`)
    : '';
  if (toNode.type !== 'router') {
    return {
      title: tr(`Llega a ${toNode.label}`, `Arrives at ${toNode.label}`),
      linkText,
      steps: [
        tr(`El destino ${destinationAddress} es suyo: no reenvía, entrega el contenido a ${trafficType.transport.name} sobre ${trafficType.transport.layer4} (puerto ${trafficType.transport.port}).`, `The destination ${destinationAddress} is its own: it does not forward, it hands the content to ${trafficType.transport.name} over ${trafficType.transport.layer4} (port ${trafficType.transport.port}).`),
        tr(`Ha cruzado ${hop.linkIndex} router(s): llega con Hop Limit ${INITIAL_HOP_LIMIT - hop.linkIndex}.`, `It has crossed ${hop.linkIndex} router(s): it arrives with Hop Limit ${INITIAL_HOP_LIMIT - hop.linkIndex}.`)
      ]
    };
  }
  const hopLimitIn = INITIAL_HOP_LIMIT - hop.linkIndex;
  const nextNode = nodesById.get(flow.nodeIds[hop.linkIndex + 2]);
  const trafficClass = `0x${toTrafficClass(slice.dscp).toString(16).padStart(2, '0')}`;
  const steps = [
    tr(`Recibe la trama por la interfaz que le une a ${fromNode.label}; el EtherType 0x86DD indica que lleva IPv6.`, `It receives the frame on the interface that connects it to ${fromNode.label}; EtherType 0x86DD says it carries IPv6.`),
    tr(`Hop Limit = ${hopLimitIn}: es mayor que 1, así que lo baja a ${hopLimitIn - 1} (si llegara a 0, descartaría el paquete y avisaría con ICMPv6 Time Exceeded).`, `Hop Limit = ${hopLimitIn}: it is greater than 1, so it lowers it to ${hopLimitIn - 1} (if it reached 0, it would drop the packet and report it with ICMPv6 Time Exceeded).`)
  ];
  if (settings.hopByHopSliceOption) {
    steps.push(
      tr(`Next Header = 0: hay cabecera Hop-by-Hop, la única que deben examinar los routers del camino. Su opción de slice dice SST ${slice.sst} · SD ${slice.sliceDifferentiator} → ${slice.label}.`, `Next Header = 0: there is a Hop-by-Hop header, the only one the routers on the path must examine. Its slice option says SST ${slice.sst} · SD ${slice.sliceDifferentiator} → ${slice.label}.`)
    );
  } else {
    steps.push(
      tr(`Next Header = ${NEXT_HEADER_BY_TRANSPORT[trafficType.transport.layer4]} (${trafficType.transport.layer4}): no hay cabeceras de extensión. Para saber la clase solo puede mirar el Traffic Class ${trafficClass} (DSCP ${slice.dscpName}).`, `Next Header = ${NEXT_HEADER_BY_TRANSPORT[trafficType.transport.layer4]} (${trafficType.transport.layer4}): there are no extension headers. To know the class it can only look at the Traffic Class ${trafficClass} (DSCP ${slice.dscpName}).`)
    );
  }
  steps.push(describeQueue(settings, slice, settings.sliceSharePercent[slice.id] ?? 0));
  if (flow.algorithmId === 'flexAlgoLatency') {
    steps.push(tr('Lee la SRH (Segment Routing): el siguiente segmento ya marca por dónde seguir, la ruta de mínima latencia de Flex-Algo 128.', 'It reads the SRH (Segment Routing): the next segment already says where to go, along the Flex-Algo 128 lowest-latency route.'));
  }
  steps.push(
    nextNode
      ? tr(`Busca ${destinationAddress} en su tabla de rutas: el prefijo más largo que coincide es ${destinationNode.prefix}, con siguiente salto ${nextNode.label}. Lo envía por ese enlace.`, `It looks up ${destinationAddress} in its routing table: the longest matching prefix is ${destinationNode.prefix}, with next hop ${nextNode.label}. It sends it over that link.`)
      : tr('No tiene ruta hacia el destino: descartaría el paquete y avisaría con ICMPv6 Destination Unreachable.', 'It has no route to the destination: it would drop the packet and report it with ICMPv6 Destination Unreachable.')
  );
  return { title: tr(`Qué hace ${toNode.label}`, `What ${toNode.label} does`), linkText, steps };
}
