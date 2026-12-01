import { toTrafficClass } from '../catalog/sliceCatalog.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { TRAFFIC_TYPE_BY_ID } from '../catalog/trafficTypes.js';
import { CONTROL_PROTOCOLS, CONTROL_ROLES } from '../catalog/protocolCatalog.js';
import { formatMs } from '../ui/labFormat.js';
import { getChunkType, summarizeChunk } from '../sctp/sctpChunkFields.js';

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
    ['Plano', 'Usuario (datos de la aplicación)'],
    ['Aplicación', `${trafficType.label} · ${trafficType.application}`],
    ['Transporte', `${trafficType.transport.name} sobre ${trafficType.transport.layer4} ${trafficType.transport.port}`],
    ['Slice', `${slice.label} · SST ${slice.sst} · 5QI ${slice.fiveQi}`],
    ['Marcado IPv6', `DSCP ${slice.dscpName} (${slice.dscp}) · Traffic Class 0x${toTrafficClass(slice.dscp).toString(16).padStart(2, '0')}`],
    ['Tamaño', `${trafficType.packetBytes} B`],
    ['Sentido', `${origin} → ${destination}`],
    ['Tramo actual', hop.label]
  ];
  if (flow) {
    rows.push(['Ruta', `${flow.nodeIds.map((nodeId) => describeNode(nodesById, nodeId)).join(' → ')} · ${flow.algorithmLabel}`]);
    rows.push(['Su flujo', `${formatMs(flow.latencyMs)} de latencia · ${flow.lossPercent.toFixed(2).replace('.', ',')} % de pérdidas`]);
  }
  rows.push(['Destino del paquete', transmission.dropped ? 'Se descarta al final de su recorrido (cola llena)' : 'Llega a su destino']);
  return { title: `Paquete de ${trafficType.label.toLowerCase()}`, color: slice.color, rows, flowId: transmission.flowId, plane: 'user' };
}

function describeControlPacket(transmission, hop) {
  const protocol = CONTROL_PROTOCOLS[transmission.protocolId];
  const rows = [
    ['Plano', 'Control (configura la red, no lleva datos del usuario)'],
    ['Protocolo', `${protocol.label} · ${protocol.transport}`],
    ['Mensaje', transmission.message || '—'],
    ['Para qué', transmission.detail || protocol.description],
    ['Entre', `${CONTROL_ROLES[transmission.fromRole] || transmission.fromRole} → ${CONTROL_ROLES[transmission.toRole] || transmission.toRole}`],
    ['Tramo actual', `${hop.label} (canal de control con la nube)`],
    ['Tamaño en el cable', transmission.bytes ? `${transmission.bytes} B con cabeceras IPv6 y de transporte` : '—']
  ];
  return { title: `Mensaje ${protocol.label}`, color: protocol.color, rows, flowId: null, plane: 'control' };
}

function describeSctpPacket(transmission, hop) {
  const packet = transmission.sctpPacket;
  const firstChunkType = getChunkType(packet.chunks[0]);
  const rows = [
    ['Plano', 'Control: señalización NGAP sobre SCTP'],
    ['Sentido', packet.from === 'gnb' ? 'gNB → AMF' : 'AMF → gNB'],
    ['Camino', `${packet.pathLabel} · ${packet.sourceAddress} → ${packet.destinationAddress}`],
    ['Chunks', packet.chunks.map(summarizeChunk).join(' + ')],
    ['Tamaño', `${packet.bytes} B con IPv6 y cabecera común SCTP`],
    ['Tramo actual', hop.label],
    ['Destino del paquete', packet.lossCause ? `Se pierde (${packet.lossCause})` : 'Llega al otro extremo']
  ];
  return { title: `Paquete SCTP · ${packet.chunks.map((chunk) => getChunkType(chunk).label).join(' + ')}`, color: firstChunkType.color, rows, flowId: null, plane: 'control', sctpPacketId: packet.id };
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
