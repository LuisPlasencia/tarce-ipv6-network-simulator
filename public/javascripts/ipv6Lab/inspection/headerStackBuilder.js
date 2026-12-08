import { toTrafficClass } from '../catalog/sliceCatalog.js';
import { getSlicePlanView, describeLinkLayerMarking } from '../catalog/slicePlan.js';
import { TRAFFIC_TYPE_BY_ID } from '../catalog/trafficTypes.js';
import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { buildAddressInPrefix, computeFlowLabel, formatFlowLabel } from '../addressing/ipv6Addressing.js';
import { tr } from '../../i18n/language.js';

const INITIAL_HOP_LIMIT = 64;
const IPV6_HEADER_BYTES = 40;
const GTP_USER_PORT = 2152;
const HOST_INTERFACE_IDENTIFIER = 0x100;
const SERVER_INTERFACE_IDENTIFIER = 0x1;
const CENTRAL_UPF_ADDRESS = '2001:db8:c0::20';
const NEXT_HEADER_NUMBERS = { hopByHop: 0, routing: 43, TCP: 6, UDP: 17 };
const PRIORITY_CODE_POINT_BY_SLICE = { urllc: 5, embb: 4, mmtc: 1, default: 0 };

function field(name, value, note = '') {
  return { name, value: String(value), note };
}

function formatTrafficClass(slice) {
  const trafficClass = toTrafficClass(slice.dscp);
  return `0x${trafficClass.toString(16).padStart(2, '0')}`;
}

function describeNextHeader(nextHeader) {
  const names = { 0: 'Hop-by-Hop', 43: 'Routing (SRH)', 6: 'TCP', 17: 'UDP' };
  return `${nextHeader} (${names[nextHeader]})`;
}

function computePortFromKey(key) {
  return 49152 + (computeFlowLabel(key) % 16384);
}

function getSegmentIdentifiers(flow, nodesById) {
  return flow.nodeIds
    .filter((nodeId) => nodesById.get(nodeId) && nodesById.get(nodeId).type === 'router')
    .map((nodeId) => nodesById.get(nodeId).srv6Locator.replace('/48', ''));
}

// Hops of a flow as the user sees them: inside a 5G access the packet crosses the radio (RAN) and the N3 tunnel (TN)
export function buildFlowHops(flow, nodesById) {
  const accessNode = nodesById.get(flow.accessId);
  const hops = [];
  if (accessNode.accessTechnology === '5g') {
    hops.push({ id: 'radio', label: tr('UE → gNB (radio NR)', 'UE → gNB (NR radio)'), kind: 'radio' });
    hops.push({ id: 'n3', label: tr('gNB → UPF (N3, red de transporte)', 'gNB → UPF (N3, transport network)'), kind: 'n3' });
  } else {
    hops.push({ id: 'access', label: tr(`Terminal → ${accessNode.label} (${ACCESS_TECHNOLOGIES[accessNode.accessTechnology].label})`, `Terminal → ${accessNode.label} (${ACCESS_TECHNOLOGIES[accessNode.accessTechnology].label})`), kind: 'access' });
  }
  for (let nodeIndex = 0; nodeIndex < flow.nodeIds.length - 1; nodeIndex++) {
    const fromNode = nodesById.get(flow.nodeIds[nodeIndex]);
    const toNode = nodesById.get(flow.nodeIds[nodeIndex + 1]);
    const fromLabel = nodeIndex === 0 && accessNode.accessTechnology === '5g' ? 'UPF' : fromNode.label;
    hops.push({ id: `link-${nodeIndex}`, label: `${fromLabel} → ${toNode.label}`, kind: 'link', routerHopsBefore: nodeIndex, linkIndex: nodeIndex });
  }
  return hops;
}

function buildLinkLayer(hop, accessNode, slice) {
  const technology = ACCESS_TECHNOLOGIES[accessNode.accessTechnology];
  if (hop.kind === 'radio' || hop.kind === 'access') {
    return {
      title: tr(`Enlace · ${technology.linkLayer}`, `Link · ${technology.linkLayer}`),
      fields: [field(tr('Marcado del slice', 'Slice marking'), describeLinkLayerMarking(technology, slice), technology.isolationNote)]
    };
  }
  return {
    title: tr('Enlace · Ethernet 802.1Q', 'Link · Ethernet 802.1Q'),
    fields: [
      field('PCP (802.1p)', PRIORITY_CODE_POINT_BY_SLICE[slice.id] ?? slice.dscp >> 3, tr('Prioridad de capa 2 derivada del DSCP', 'Layer-2 priority derived from the DSCP')),
      field('EtherType', '0x86DD (IPv6)')
    ]
  };
}

function buildIpv6Header({ title, source, destination, slice, flowLabel, payloadBytes, nextHeader, hopLimit }) {
  return {
    title,
    fields: [
      field(tr('Versión', 'Version'), 6),
      field('Traffic Class', `${formatTrafficClass(slice)} (DSCP ${slice.dscpName} = ${slice.dscp}, ECN 00)`, tr('DSCP en los 6 bits altos; el mapeo 5QI → DSCP es de operador', 'DSCP in the upper 6 bits; the 5QI → DSCP mapping is up to the operator')),
      field('Flow Label', formatFlowLabel(flowLabel), tr('Hash del flujo: los routers lo usan para ECMP sin mirar el transporte', 'Flow hash: routers use it for ECMP without looking at the transport')),
      field('Payload Length', `${payloadBytes} B`),
      field('Next Header', describeNextHeader(nextHeader)),
      field('Hop Limit', hopLimit, tr('Cada router lo reduce en 1', 'Each router decreases it by 1')),
      field(tr('Origen', 'Source'), source),
      field(tr('Destino', 'Destination'), destination)
    ]
  };
}

// Header stack of the flow's packets at the given hop, from link layer up to the application payload
export function buildHeaderStack({ flow, hop, nodesById, settings, accessSnapshot }) {
  const accessNode = nodesById.get(flow.accessId);
  const destinationNode = nodesById.get(flow.nodeIds[flow.nodeIds.length - 1]);
  const slice = getSlicePlanView(settings.slicePlan).getSlice(flow.sliceId);
  const trafficType = TRAFFIC_TYPE_BY_ID[flow.trafficTypeId];
  const hostAddress = buildAddressInPrefix(accessNode.prefix, HOST_INTERFACE_IDENTIFIER);
  const serverAddress = buildAddressInPrefix(destinationNode.prefix, SERVER_INTERFACE_IDENTIFIER);
  const flowLabel = computeFlowLabel(flow.id);
  const usesSegmentRouting = flow.algorithmId === 'flexAlgoLatency';
  const segmentIdentifiers = usesSegmentRouting ? getSegmentIdentifiers(flow, nodesById) : [];
  const usesHopByHop = settings.hopByHopSliceOption;
  const transportNextHeader = NEXT_HEADER_NUMBERS[trafficType.transport.layer4];
  const routerHopsBefore = hop.kind === 'link' ? hop.routerHopsBefore : 0;
  const hopLimit = INITIAL_HOP_LIMIT - routerHopsBefore;

  const layers = [buildLinkLayer(hop, accessNode, slice)];
  const extensionBytes = (usesHopByHop ? 8 : 0) + (usesSegmentRouting ? 8 + 16 * segmentIdentifiers.length : 0);
  const transportBytes = trafficType.transport.layer4 === 'TCP' ? 20 : 8;
  const innerPayloadBytes = trafficType.packetBytes - IPV6_HEADER_BYTES;

  if (hop.kind === 'n3') {
    const upfPlacement = accessSnapshot && accessSnapshot.effectiveUpfPlacementBySlice ? accessSnapshot.effectiveUpfPlacementBySlice[slice.id] : 'central';
    const edgeRouter = nodesById.get(flow.nodeIds[1]);
    const upfAddress = upfPlacement === 'edge' ? edgeRouter.loopback : CENTRAL_UPF_ADDRESS;
    layers.push(
      buildIpv6Header({
        title: tr('IPv6 exterior (túnel N3)', 'Outer IPv6 (N3 tunnel)'),
        source: buildAddressInPrefix(accessNode.prefix, 1),
        destination: tr(`${upfAddress} (UPF ${upfPlacement === 'edge' ? 'de borde' : 'central'})`, `${upfAddress} (${upfPlacement === 'edge' ? 'edge' : 'central'} UPF)`),
        slice,
        flowLabel,
        payloadBytes: innerPayloadBytes + IPV6_HEADER_BYTES + 16,
        nextHeader: NEXT_HEADER_NUMBERS.UDP,
        hopLimit: INITIAL_HOP_LIMIT
      }),
      { title: 'UDP', fields: [field(tr('Puerto destino', 'Destination port'), `${GTP_USER_PORT} (GTP-U)`), field(tr('Puerto origen', 'Source port'), GTP_USER_PORT)] },
      {
        title: 'GTP-U',
        fields: [
          field('TEID', `0x${computeFlowLabel(`${flow.id}|teid`).toString(16).padStart(8, '0')}`, tr('Identifica el túnel de la sesión PDU', 'Identifies the tunnel of the PDU session')),
          field('QFI', slice.priorityRank, tr(`Flujo QoS del slice; 5QI ${slice.fiveQi}`, `QoS flow of the slice; 5QI ${slice.fiveQi}`)),
          field('S-NSSAI', `SST ${slice.sst} · SD ${slice.sliceDifferentiator} (${slice.label})`)
        ]
      }
    );
  }

  const innerTitle = hop.kind === 'n3' ? tr('IPv6 interior (paquete del usuario)', 'Inner IPv6 (user packet)') : 'IPv6';
  const firstNextHeader = usesHopByHop ? NEXT_HEADER_NUMBERS.hopByHop : usesSegmentRouting ? NEXT_HEADER_NUMBERS.routing : transportNextHeader;
  layers.push(
    buildIpv6Header({
      title: innerTitle,
      source: hostAddress,
      destination: usesSegmentRouting && hop.kind === 'link' ? tr(`${segmentIdentifiers[Math.min(routerHopsBefore, segmentIdentifiers.length - 1)]} (SID activo)`, `${segmentIdentifiers[Math.min(routerHopsBefore, segmentIdentifiers.length - 1)]} (active SID)`) : serverAddress,
      slice,
      flowLabel,
      payloadBytes: innerPayloadBytes + extensionBytes,
      nextHeader: firstNextHeader,
      hopLimit
    })
  );
  if (usesHopByHop) {
    layers.push({
      title: tr('Extensión Hop-by-Hop', 'Hop-by-Hop extension'),
      fields: [
        field('Next Header', describeNextHeader(usesSegmentRouting ? NEXT_HEADER_NUMBERS.routing : transportNextHeader)),
        field(tr('Opción VTN / slice ID', 'VTN / slice ID option'), `SST ${slice.sst} · SD ${slice.sliceDifferentiator}`, tr('Propuesta en borrador del IETF: cada router puede leer el slice sin inspeccionar más', 'Proposed in an IETF draft: each router can read the slice without inspecting further')),
        field(tr('Tamaño', 'Size'), '8 B')
      ]
    });
  }
  if (usesSegmentRouting) {
    const segmentsLeft = hop.kind === 'link' ? Math.max(0, segmentIdentifiers.length - 1 - routerHopsBefore) : segmentIdentifiers.length - 1;
    layers.push({
      title: tr('Extensión Routing · SRH (SRv6)', 'Routing extension · SRH (SRv6)'),
      fields: [
        field('Next Header', describeNextHeader(transportNextHeader)),
        field('Routing Type', '4 (Segment Routing)'),
        field('Segments Left', segmentsLeft),
        field(tr('Lista de SID', 'SID list'), [...segmentIdentifiers].reverse().join(', '), tr('Se guarda en orden inverso; Flex-Algo 128 eligió la ruta de mínima latencia', 'Stored in reverse order; Flex-Algo 128 chose the lowest-latency route')),
        field(tr('Destino final', 'Final destination'), serverAddress)
      ]
    });
  }
  const sourcePort = computePortFromKey(flow.id);
  layers.push({
    title: `${trafficType.transport.layer4} · ${trafficType.transport.name}`,
    fields: [
      field(tr('Puerto origen', 'Source port'), sourcePort),
      field(tr('Puerto destino', 'Destination port'), trafficType.transport.port),
      ...(trafficType.transport.layer4 === 'TCP' ? [field('Flags', 'ACK, PSH'), field(tr('Ventana', 'Window'), '65 535')] : [field(tr('Longitud', 'Length'), `${innerPayloadBytes} B`)])
    ]
  });
  layers.push({ title: tr(`Aplicación · ${trafficType.application}`, `Application · ${trafficType.application}`), fields: [field(tr('Contenido', 'Content'), trafficType.samplePayload)] });
  return layers;
}

// Chain of headers linked by Next Header, from the fixed IPv6 header to the application
export function buildHeaderChain({ flow, settings }) {
  const trafficType = TRAFFIC_TYPE_BY_ID[flow.trafficTypeId];
  const transportNextHeader = NEXT_HEADER_NUMBERS[trafficType.transport.layer4];
  const usesSegmentRouting = flow.algorithmId === 'flexAlgoLatency';
  const chain = [{ label: 'IPv6 (40 B)' }];
  if (settings.hopByHopSliceOption) {
    chain.push({ label: 'Hop-by-Hop', nextHeader: NEXT_HEADER_NUMBERS.hopByHop });
  }
  if (usesSegmentRouting) {
    chain.push({ label: 'Routing (SRH)', nextHeader: NEXT_HEADER_NUMBERS.routing });
  }
  chain.push({ label: trafficType.transport.layer4, nextHeader: transportNextHeader });
  chain.push({ label: trafficType.transport.name });
  return chain;
}
