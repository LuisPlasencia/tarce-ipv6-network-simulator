import { toTrafficClass } from '../catalog/sliceCatalog.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { TRAFFIC_TYPE_BY_ID } from '../catalog/trafficTypes.js';
import { CONTROL_PROTOCOLS, CONTROL_ROLES } from '../catalog/protocolCatalog.js';
import { formatMs } from '../ui/labFormat.js';
import { getChunkType, summarizeChunk } from '../sctp/sctpChunkFields.js';
import { tr } from '../../i18n/language.js';

function describeNode(nodesById, nodeId) {
  const node = nodesById.get(nodeId);
  return node ? node.label : nodeId;
}

function describeHop(transmission, hopIndex, nodesById) {
  const fromNodeId = transmission.nodePath[hopIndex];
  const toNodeId = transmission.nodePath[hopIndex + 1];
  return { fromNodeId, toNodeId, label: `${describeNode(nodesById, fromNodeId)} → ${describeNode(nodesById, toNodeId)}` };
}

function describeUserPacket(transmission, hop, snapshot, nodesById) {
  const slice = getSlicePlanView(snapshot ? snapshot.settings.slicePlan : null).getSlice(transmission.sliceId);
  const trafficType = TRAFFIC_TYPE_BY_ID[transmission.trafficTypeId];
  const flow = snapshot ? snapshot.flows.find((candidate) => candidate.id === transmission.flowId) : null;
  const origin = describeNode(nodesById, transmission.nodePath[0]);
  const destination = describeNode(nodesById, transmission.nodePath[transmission.nodePath.length - 1]);
  const rows = [
    [tr('Plano', 'Plane'), tr('Usuario (datos de la aplicación)', 'User (application data)')],
    [tr('Aplicación', 'Application'), `${trafficType.label} · ${trafficType.application}`],
    [tr('Transporte', 'Transport'), tr(`${trafficType.transport.name} sobre ${trafficType.transport.layer4} ${trafficType.transport.port}`, `${trafficType.transport.name} over ${trafficType.transport.layer4} ${trafficType.transport.port}`)],
    ['Slice', `${slice.label} · SST ${slice.sst} · 5QI ${slice.fiveQi}`],
    [tr('Marcado IPv6', 'IPv6 marking'), `DSCP ${slice.dscpName} (${slice.dscp}) · Traffic Class 0x${toTrafficClass(slice.dscp).toString(16).padStart(2, '0')}`],
    [tr('Tamaño', 'Size'), `${trafficType.packetBytes} B`],
    [tr('Sentido', 'Direction'), `${origin} → ${destination}`],
    [tr('Tramo actual', 'Current segment'), hop.label]
  ];
  if (flow) {
    rows.push([tr('Ruta', 'Route'), `${flow.nodeIds.map((nodeId) => describeNode(nodesById, nodeId)).join(' → ')} · ${flow.algorithmLabel}`]);
    rows.push([tr('Su flujo', 'Its flow'), tr(`${formatMs(flow.latencyMs)} de latencia · ${flow.lossPercent.toFixed(2).replace('.', ',')} % de pérdidas`, `${formatMs(flow.latencyMs)} latency · ${flow.lossPercent.toFixed(2)} % loss`)]);
  }
  rows.push([tr('Destino del paquete', 'Packet fate'), transmission.dropped ? tr('Se descarta al final de su recorrido (cola llena)', 'Dropped at the end of its trip (queue full)') : tr('Llega a su destino', 'Reaches its destination')]);
  return { title: tr(`Paquete de ${trafficType.label.toLowerCase()}`, `${trafficType.label} packet`), color: slice.color, rows, flowId: transmission.flowId, plane: 'user' };
}

function describeControlPacket(transmission, hop) {
  const protocol = CONTROL_PROTOCOLS[transmission.protocolId];
  const rows = [
    [tr('Plano', 'Plane'), tr('Control (configura la red, no lleva datos del usuario)', 'Control (configures the network, carries no user data)')],
    [tr('Protocolo', 'Protocol'), `${protocol.label} · ${protocol.transport}`],
    [tr('Mensaje', 'Message'), transmission.message || '—'],
    [tr('Para qué', 'Purpose'), transmission.detail || protocol.description],
    [tr('Entre', 'Between'), `${CONTROL_ROLES[transmission.fromRole] || transmission.fromRole} → ${CONTROL_ROLES[transmission.toRole] || transmission.toRole}`],
    [tr('Tramo actual', 'Current segment'), tr(`${hop.label} (canal de control con la nube)`, `${hop.label} (control channel with the cloud)`)],
    [tr('Tamaño en el cable', 'Size on the wire'), transmission.bytes ? tr(`${transmission.bytes} B con cabeceras IPv6 y de transporte`, `${transmission.bytes} B with IPv6 and transport headers`) : '—']
  ];
  return { title: tr(`Mensaje ${protocol.label}`, `${protocol.label} message`), color: protocol.color, rows, flowId: null, plane: 'control' };
}

function describeSctpPacket(transmission, hop) {
  const packet = transmission.sctpPacket;
  const firstChunkType = getChunkType(packet.chunks[0]);
  const rows = [
    [tr('Plano', 'Plane'), tr('Control: señalización NGAP sobre SCTP', 'Control: NGAP signalling over SCTP')],
    [tr('Sentido', 'Direction'), packet.from === 'gnb' ? 'gNB → AMF' : 'AMF → gNB'],
    [tr('Camino', 'Path'), `${packet.pathLabel} · ${packet.sourceAddress} → ${packet.destinationAddress}`],
    ['Chunks', packet.chunks.map(summarizeChunk).join(' + ')],
    [tr('Tamaño', 'Size'), tr(`${packet.bytes} B con IPv6 y cabecera común SCTP`, `${packet.bytes} B with IPv6 and the SCTP common header`)],
    [tr('Tramo actual', 'Current segment'), hop.label],
    [tr('Destino del paquete', 'Packet fate'), packet.lossCause ? tr(`Se pierde (${packet.lossCause})`, `Lost (${packet.lossCause})`) : tr('Llega al otro extremo', 'Reaches the other end')]
  ];
  return { title: tr(`Paquete SCTP · ${packet.chunks.map((chunk) => getChunkType(chunk).label).join(' + ')}`, `SCTP packet · ${packet.chunks.map((chunk) => getChunkType(chunk).label).join(' + ')}`), color: firstChunkType.color, rows, flowId: null, plane: 'control', sctpPacketId: packet.id };
}

// Plain-language description of an animated packet, for the tooltip and the pinned card
export function describeTransmission({ transmission, hopIndex, snapshot, nodesById }) {
  const hop = describeHop(transmission, hopIndex, nodesById);
  let description;
  if (transmission.kind === 'control') {
    description = describeControlPacket(transmission, hop);
  } else if (transmission.kind === 'sctp') {
    description = describeSctpPacket(transmission, hop);
  } else {
    description = describeUserPacket(transmission, hop, snapshot, nodesById);
  }
  return { ...description, hop };
}
