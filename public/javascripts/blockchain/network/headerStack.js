import { tr } from '../../i18n/language.js';
import { MESSAGE_TYPES, LONG_HEADER_OVERHEAD_BYTES } from './messageCatalog.js';
import { P2P_PORT } from '../chord/chordIdentifiers.js';

const HTTP3_PORT = 443;

function field(name, value, note = '') {
  return { name, value: String(value), note };
}

function describePeer(reference) {
  return reference ? `${reference.peerId} · #${reference.chordId}` : 'null';
}

// Application fields of each message type, in the order a decoder would show them
function payloadFields(entry) {
  const payload = entry.payload || {};
  switch (entry.type) {
    case 'FIND_SUCCESSOR':
      return [field('key', payload.key, tr('Clave buscada (0-255)', 'Key looked up (0-255)')), field('origin', describePeer(payload.origin), tr('A quién hay que responder', 'Who must get the answer')),
        field('lookup_id', payload.lookupId), field('purpose', payload.purpose), field('hop_count', payload.hopCount, tr('Saltos del overlay hasta aquí', 'Overlay hops so far'))];
    case 'SUCCESSOR_FOUND':
      return [field('lookup_id', payload.lookupId), field('key', payload.key), field('owner', describePeer(payload.owner), tr('Peer responsable de la clave', 'Peer responsible for the key')), field('hop_count', payload.hopCount)];
    case 'GET_PREDECESSOR':
      return [field('asker', describePeer(payload.asker))];
    case 'PREDECESSOR_REPLY':
      return [field('predecessor', describePeer(payload.predecessor)), field('successor_list', (payload.successorList || []).map(describePeer).join(', '))];
    case 'NOTIFY':
      return [field('candidate', describePeer(payload.candidate), tr('Se propone como predecesor', 'Offers itself as predecessor'))];
    case 'PING':
      return [field('asker', describePeer(payload.asker))];
    case 'LEAVE':
      return [field('leaving', describePeer(payload.leaving)), field('new_predecessor', describePeer(payload.newPredecessor)),
        field('new_successor_list', (payload.newSuccessorList || []).map(describePeer).join(', '))];
    case 'QUIC_INITIAL':
      return [field('TLS', 'ClientHello', tr('Grupos de claves, cifrados y extensión quic_transport_parameters', 'Key groups, ciphers and the quic_transport_parameters extension'))];
    case 'QUIC_HANDSHAKE':
      return [field('TLS', 'ServerHello · EncryptedExtensions · Certificate · Finished', tr('Tras esto, los datos ya pueden ir cifrados (1-RTT)', 'After this, data can already be encrypted (1-RTT)'))];
    default:
      return Object.entries(payload.fields || {}).map(([name, value]) => field(name, value));
  }
}

// The layers of one message as the inspector shows them: IPv6, UDP, QUIC and either HTTP/3 or the P2P payload
export function buildMessageHeaderStack(entry, addressOf) {
  const definition = MESSAGE_TYPES[entry.type];
  const isQuicHandshake = definition.layer === 'quic';
  const isHttp = definition.layer === 'http3';
  const sourcePort = isHttp && entry.type === 'HTTP_RESPONSE' ? HTTP3_PORT : P2P_PORT;
  const destinationPort = isHttp && entry.type === 'HTTP_POST_TX' ? HTTP3_PORT : P2P_PORT;
  const layers = [
    {
      title: 'IPv6',
      bytes: 40,
      fields: [
        field('Source', addressOf(entry.fromPeerId)),
        field('Destination', addressOf(entry.toPeerId)),
        field('Next Header', '17 (UDP)'),
        field('Hop Limit', `64 → ${64 - entry.routerHops}`, tr(`Cruza ${entry.routerHops} routers`, `Crosses ${entry.routerHops} routers`)),
        field('Payload Length', entry.bytes - 40)
      ]
    },
    { title: 'UDP', bytes: 8, fields: [field('Source Port', sourcePort), field('Destination Port', destinationPort), field('Length', entry.bytes - 40)] },
    isQuicHandshake
      ? {
        title: tr('QUIC (cabecera larga)', 'QUIC (long header)'),
        bytes: LONG_HEADER_OVERHEAD_BYTES - 48,
        fields: [field('Header Form', '1 (long)'), field('Packet Type', entry.type === 'QUIC_INITIAL' ? 'Initial' : 'Handshake'), field('Version', '0x00000001'),
          field('DCID / SCID', tr('8 bytes cada uno', '8 bytes each')), field('Token', entry.type === 'QUIC_INITIAL' ? tr('vacío', 'empty') : '—')]
      }
      : {
        title: tr('QUIC (cabecera corta, 1-RTT)', 'QUIC (short header, 1-RTT)'),
        bytes: 11 + 3 + 16,
        fields: [field('Header Form', '0 (short)'), field('Destination Connection ID', tr('8 bytes', '8 bytes'), tr('Sobrevive a cambios de dirección', 'Survives address changes')),
          field('Packet Number', tr('2 bytes, cifrado', '2 bytes, encrypted')), field('Frame', isHttp ? 'STREAM (HTTP/3)' : 'STREAM'), field('AEAD tag', tr('16 bytes (TLS 1.3)', '16 bytes (TLS 1.3)'))]
      }
  ];
  if (isHttp) {
    layers.push({
      title: 'HTTP/3',
      bytes: 40,
      fields: entry.type === 'HTTP_POST_TX'
        ? [field('HEADERS', ':method POST · :path /tx · content-type application/json', tr('Comprimidas con QPACK', 'Compressed with QPACK')), field('DATA', tr('La transacción firmada', 'The signed transaction'))]
        : [field('HEADERS', `:status ${entry.payload?.status ?? 202}`)]
    });
  }
  const applicationTitle = isQuicHandshake ? 'TLS 1.3' : definition.layer === 'chord' ? 'Chord (RedP2PAcademica)' : isHttp ? 'BLKacademica' : 'Blockchain (BLKacademica)';
  layers.push({ title: `${applicationTitle} · ${entry.type}`, bytes: definition.baseBytes, purpose: definition.purpose, fields: payloadFields(entry) });
  return layers;
}
