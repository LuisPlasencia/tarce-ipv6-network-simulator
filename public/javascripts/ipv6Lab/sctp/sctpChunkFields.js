import { CHUNK_TYPES, COMMON_HEADER_BYTES, IPV6_HEADER_BYTES, SCTP_STREAMS } from './sctpCatalog.js';
import { tr } from '../../i18n/language.js';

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
        ? tr(`SACK hasta ${chunk.cumulativeTsnAck} + huecos ${chunk.gapBlocks.map((block) => `${chunk.cumulativeTsnAck + block.start}-${chunk.cumulativeTsnAck + block.end}`).join(', ')}`, `SACK up to ${chunk.cumulativeTsnAck} + gaps ${chunk.gapBlocks.map((block) => `${chunk.cumulativeTsnAck + block.start}-${chunk.cumulativeTsnAck + block.end}`).join(', ')}`)
        : tr(`SACK hasta ${chunk.cumulativeTsnAck}`, `SACK up to ${chunk.cumulativeTsnAck}`);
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
        field('Initiate Tag', formatTag(chunk.initiateTag), tr('El otro extremo pondrá esta etiqueta en cada paquete: descarta los que no la lleven', 'The other end will put this tag in every packet: packets without it are discarded')),
        field('a_rwnd', `${chunk.advertisedWindow} B`, tr('Ventana de recepción anunciada', 'Advertised receive window')),
        field(tr('Streams de salida / entrada', 'Outbound / inbound streams'), `${chunk.outboundStreams} / ${chunk.inboundStreams}`),
        field(tr('TSN inicial', 'Initial TSN'), chunk.initialTsn),
        field(tr('Direcciones IPv6', 'IPv6 addresses'), chunk.addresses.join(', '), tr('Multihoming: todas las direcciones del extremo', 'Multihoming: every address of the endpoint')),
        ...(chunk.cookie ? [field('State Cookie', tr(`${chunk.cookie.lengthBytes} B firmados (HMAC)`, `${chunk.cookie.lengthBytes} B signed (HMAC)`), tr('Contiene todo el estado; el AMF no guarda nada hasta recibirla de vuelta', 'It holds the whole state; the AMF stores nothing until it gets it back'))] : [])
      ];
    case 'COOKIE_ECHO':
      return [field('Cookie', `${chunk.cookie.lengthBytes} B`, tr('La misma cookie del INIT-ACK, devuelta sin tocar', 'The same cookie as in the INIT-ACK, returned untouched'))];
    case 'DATA':
      return [
        field('Flags U/B/E', '0/1/1', tr('Mensaje completo en un solo chunk (B = inicio, E = fin)', 'Whole message in a single chunk (B = beginning, E = end)')),
        field('TSN', chunk.tsn, tr('Número de secuencia de toda la asociación: sirve para confirmar y retransmitir', 'Sequence number for the whole association: used to acknowledge and retransmit')),
        field('Stream Identifier', `${chunk.streamId} (${STREAM_LABEL_BY_ID[chunk.streamId]})`),
        field('Stream Sequence Number', chunk.ssn, tr('Orden dentro de su stream: es lo que decide la entrega a NGAP', 'Order within its stream: it decides delivery to NGAP')),
        field('Payload Protocol Identifier', `${chunk.payloadProtocolIdentifier} (NGAP)`),
        field(tr('Mensaje NGAP', 'NGAP message'), `${chunk.message} · ${chunk.payloadBytes} B`),
        ...(chunk.isRetransmission ? [field(tr('Retransmisión', 'Retransmission'), tr('sí', 'yes'), tr('Mismo TSN y SSN que el original', 'Same TSN and SSN as the original'))] : [])
      ];
    case 'SACK':
      return [
        field('Cumulative TSN Ack', chunk.cumulativeTsnAck, tr('Todo hasta aquí ha llegado seguido', 'Everything up to here has arrived in order')),
        field('a_rwnd', `${chunk.advertisedWindow} B`),
        field(
          'Gap Ack Blocks',
          chunk.gapBlocks.length > 0 ? chunk.gapBlocks.map((block) => `TSN ${chunk.cumulativeTsnAck + block.start}–${chunk.cumulativeTsnAck + block.end}`).join(', ') : tr('ninguno', 'none'),
          tr('Bloques que han llegado por encima de un hueco', 'Blocks that have arrived above a gap')
        ),
        field(tr('TSN duplicados', 'Duplicate TSNs'), chunk.duplicateTsns.length > 0 ? chunk.duplicateTsns.join(', ') : tr('ninguno', 'none'))
      ];
    case 'HEARTBEAT':
    case 'HEARTBEAT_ACK':
      return [
        field('Heartbeat Info', tr(`${chunk.heartbeatInfo.address} · enviado en el tick ${chunk.heartbeatInfo.sentTick}`, `${chunk.heartbeatInfo.address} · sent at tick ${chunk.heartbeatInfo.sentTick}`), tr('El otro extremo lo devuelve sin cambios en HEARTBEAT-ACK', 'The other end returns it unchanged in HEARTBEAT-ACK'))
      ];
    case 'SHUTDOWN':
      return [field('Cumulative TSN Ack', chunk.cumulativeTsnAck, tr('Confirma lo recibido antes de cerrar', 'Acknowledges what was received before closing'))];
    case 'SHUTDOWN_COMPLETE':
      return [field('Flag T', 0, tr('La etiqueta de verificación es la del otro extremo', 'The verification tag is the other end\'s'))];
    default:
      return [];
  }
}

export function describePacketHeaders(packet) {
  return [
    {
      title: 'IPv6',
      fields: [field(tr('Origen', 'Source'), packet.sourceAddress), field(tr('Destino', 'Destination'), packet.destinationAddress), field('Next Header', '132 (SCTP)')]
    },
    {
      title: tr('Cabecera común SCTP', 'SCTP common header'),
      fields: [
        field(tr('Puerto origen', 'Source port'), packet.sourcePort),
        field(tr('Puerto destino', 'Destination port'), packet.destinationPort, tr('NGAP escucha en el 38412', 'NGAP listens on 38412')),
        field('Verification Tag', formatTag(packet.verificationTag), packet.verificationTag === 0 ? tr('Solo el INIT va con 0', 'Only INIT carries 0') : tr('Etiqueta del extremo que recibe', 'Tag of the receiving end')),
        field('Checksum', formatChecksum(packet), tr('CRC32c de todo el paquete', 'CRC32c of the whole packet'))
      ]
    },
    ...packet.chunks.map((chunk) => ({ title: tr(`Chunk ${getChunkType(chunk).label} (tipo ${getChunkType(chunk).code})`, `${getChunkType(chunk).label} chunk (type ${getChunkType(chunk).code})`), fields: describeChunkFields(chunk) }))
  ];
}
