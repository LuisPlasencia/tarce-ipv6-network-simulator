import { CHUNK_TYPES, COMMON_HEADER_BYTES, IPV6_HEADER_BYTES, SCTP_STREAMS } from './sctpCatalog.js';

const CHUNK_HEADER_BYTES = 4;
const STREAM_LABEL_BY_ID = Object.fromEntries(SCTP_STREAMS.map((stream) => [stream.id, stream.label]));

function padToFourBytes(length) {
  return Math.ceil(length / 4) * 4;
}

function formatTag(tag) {
  return tag ? `0x${tag.toString(16).padStart(8, '0')}` : '0x00000000';
}

// Stand-in for the CRC32c checksum: a stable hash of the packet so the value looks plausible and does not flicker
function formatChecksum(packet) {
  let hash = 2166136261;
  for (const character of `${packet.id}|${packet.from}|${packet.chunks.map((chunk) => chunk.type).join()}`) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return `0x${hash.toString(16).padStart(8, '0')}`;
}

export function getChunkType(chunk) {
  return CHUNK_TYPES[chunk.type];
}

function measureChunkBytes(chunk) {
  switch (chunk.type) {
    case 'DATA':
      return padToFourBytes(16 + chunk.payloadBytes);
    case 'INIT':
    case 'INIT_ACK':
      return 20 + chunk.addresses.length * 20 + (chunk.cookie ? CHUNK_HEADER_BYTES + chunk.cookie.lengthBytes : 0);
    case 'COOKIE_ECHO':
      return CHUNK_HEADER_BYTES + chunk.cookie.lengthBytes;
    case 'SACK':
      return 16 + 4 * chunk.gapBlocks.length + 4 * chunk.duplicateTsns.length;
    case 'HEARTBEAT':
    case 'HEARTBEAT_ACK':
      return CHUNK_HEADER_BYTES + 4 + 28;
    case 'SHUTDOWN':
      return 8;
    default:
      return CHUNK_HEADER_BYTES;
  }
}

export function measurePacketBytes(packet) {
  return IPV6_HEADER_BYTES + COMMON_HEADER_BYTES + packet.chunks.reduce((total, chunk) => total + measureChunkBytes(chunk), 0);
}

export function summarizeChunk(chunk) {
  const label = getChunkType(chunk).label;
  switch (chunk.type) {
    case 'DATA':
      return `${chunk.isRetransmission ? 'DATA (retx)' : 'DATA'} TSN ${chunk.tsn} · S${chunk.streamId} · SSN ${chunk.ssn} · ${chunk.message}`;
    case 'SACK':
      return chunk.gapBlocks.length > 0
        ? `SACK hasta ${chunk.cumulativeTsnAck} + huecos ${chunk.gapBlocks.map((block) => `${chunk.cumulativeTsnAck + block.start}-${chunk.cumulativeTsnAck + block.end}`).join(', ')}`
        : `SACK hasta ${chunk.cumulativeTsnAck}`;
    case 'HEARTBEAT':
    case 'HEARTBEAT_ACK':
      return `${label} (${chunk.heartbeatInfo.address})`;
    default:
      return label;
  }
}

function field(name, value, note = '') {
  return { name, value: String(value), note };
}

export function describeChunkFields(chunk) {
  switch (chunk.type) {
    case 'INIT':
    case 'INIT_ACK':
      return [
        field('Initiate Tag', formatTag(chunk.initiateTag), 'El otro extremo pondrá esta etiqueta en cada paquete: descarta los que no la lleven'),
        field('a_rwnd', `${chunk.advertisedWindow} B`, 'Ventana de recepción anunciada'),
        field('Streams de salida / entrada', `${chunk.outboundStreams} / ${chunk.inboundStreams}`),
        field('TSN inicial', chunk.initialTsn),
        field('Direcciones IPv6', chunk.addresses.join(', '), 'Multihoming: todas las direcciones del extremo'),
        ...(chunk.cookie ? [field('State Cookie', `${chunk.cookie.lengthBytes} B firmados (HMAC)`, 'Contiene todo el estado; el AMF no guarda nada hasta recibirla de vuelta')] : [])
      ];
    case 'COOKIE_ECHO':
      return [field('Cookie', `${chunk.cookie.lengthBytes} B`, 'La misma cookie del INIT-ACK, devuelta sin tocar')];
    case 'DATA':
      return [
        field('Flags U/B/E', '0/1/1', 'Mensaje completo en un solo chunk (B = inicio, E = fin)'),
        field('TSN', chunk.tsn, 'Número de secuencia de toda la asociación: sirve para confirmar y retransmitir'),
        field('Stream Identifier', `${chunk.streamId} (${STREAM_LABEL_BY_ID[chunk.streamId]})`),
        field('Stream Sequence Number', chunk.ssn, 'Orden dentro de su stream: es lo que decide la entrega a NGAP'),
        field('Payload Protocol Identifier', `${chunk.payloadProtocolIdentifier} (NGAP)`),
        field('Mensaje NGAP', `${chunk.message} · ${chunk.payloadBytes} B`),
        ...(chunk.isRetransmission ? [field('Retransmisión', 'sí', 'Mismo TSN y SSN que el original')] : [])
      ];
    case 'SACK':
      return [
        field('Cumulative TSN Ack', chunk.cumulativeTsnAck, 'Todo hasta aquí ha llegado seguido'),
        field('a_rwnd', `${chunk.advertisedWindow} B`),
        field(
          'Gap Ack Blocks',
          chunk.gapBlocks.length > 0 ? chunk.gapBlocks.map((block) => `TSN ${chunk.cumulativeTsnAck + block.start}–${chunk.cumulativeTsnAck + block.end}`).join(', ') : 'ninguno',
          'Bloques que han llegado por encima de un hueco'
        ),
        field('TSN duplicados', chunk.duplicateTsns.length > 0 ? chunk.duplicateTsns.join(', ') : 'ninguno')
      ];
    case 'HEARTBEAT':
    case 'HEARTBEAT_ACK':
      return [
        field('Heartbeat Info', `${chunk.heartbeatInfo.address} · enviado en el tick ${chunk.heartbeatInfo.sentTick}`, 'El otro extremo lo devuelve sin cambios en HEARTBEAT-ACK')
      ];
    case 'SHUTDOWN':
      return [field('Cumulative TSN Ack', chunk.cumulativeTsnAck, 'Confirma lo recibido antes de cerrar')];
    case 'SHUTDOWN_COMPLETE':
      return [field('Flag T', 0, 'La etiqueta de verificación es la del otro extremo')];
    default:
      return [];
  }
}

export function describePacketHeaders(packet) {
  return [
    {
      title: 'IPv6',
      fields: [field('Origen', packet.sourceAddress), field('Destino', packet.destinationAddress), field('Next Header', '132 (SCTP)')]
    },
    {
      title: 'Cabecera común SCTP',
      fields: [
        field('Puerto origen', packet.sourcePort),
        field('Puerto destino', packet.destinationPort, 'NGAP escucha en el 38412'),
        field('Verification Tag', formatTag(packet.verificationTag), packet.verificationTag === 0 ? 'Solo el INIT va con 0' : 'Etiqueta del extremo que recibe'),
        field('Checksum', formatChecksum(packet), 'CRC32c de todo el paquete')
      ]
    },
    ...packet.chunks.map((chunk) => ({ title: `Chunk ${getChunkType(chunk).label} (tipo ${getChunkType(chunk).code})`, fields: describeChunkFields(chunk) }))
  ];
}
