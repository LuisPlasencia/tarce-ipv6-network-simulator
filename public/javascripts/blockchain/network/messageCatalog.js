import { tr } from '../../i18n/language.js';

export const MESSAGE_CATEGORIES = {
  MAINTENANCE: 'maintenance',
  LOOKUP: 'lookup',
  MEMBERSHIP: 'membership',
  BLOCKCHAIN: 'blockchain',
  CLIENT: 'client',
  TRANSPORT: 'transport'
};

// Why nobody answers: the terminal is switched off, or it is on but no longer runs the P2P application
export const LOSS_CAUSES = { CRASHED: 'crashed', LEFT: 'left' };

export const CATEGORY_LABELS = {
  maintenance: tr('Mantenimiento de Chord', 'Chord maintenance'),
  lookup: tr('Búsquedas Chord', 'Chord lookups'),
  membership: tr('Altas y bajas', 'Joins and leaves'),
  blockchain: tr('Blockchain', 'Blockchain'),
  client: tr('Cliente HTTP/3', 'HTTP/3 client'),
  transport: tr('Apertura QUIC', 'QUIC handshake')
};

export const CATEGORY_COLORS = {
  maintenance: '#9AA9BA',
  lookup: '#2F5BEA',
  membership: '#7B3FB8',
  blockchain: '#E0A100',
  client: '#1E9E6A',
  transport: '#5B6B7C'
};

// Application payload sizes in bytes (the transport headers are added on top); "perItem" grows with lists
export const MESSAGE_TYPES = {
  FIND_SUCCESSOR: { layer: 'chord', baseBytes: 64, purpose: tr('Pregunta quién es el sucesor de una clave; se reenvía al finger más cercano', 'Asks who the successor of a key is; it is forwarded to the closest finger') },
  SUCCESSOR_FOUND: { layer: 'chord', baseBytes: 80, purpose: tr('Respuesta directa al origen con el nodo responsable de la clave', 'Direct answer to the origin with the node responsible for the key') },
  GET_PREDECESSOR: { layer: 'chord', baseBytes: 32, purpose: tr('stabilize(): pregunta al sucesor por su predecesor', 'stabilize(): asks the successor for its predecessor') },
  PREDECESSOR_REPLY: { layer: 'chord', baseBytes: 40, perItemBytes: 40, purpose: tr('Predecesor y lista de sucesores del que responde', 'Predecessor and successor list of the replying node') },
  NOTIFY: { layer: 'chord', baseBytes: 48, purpose: tr('notify(): «creo que soy tu predecesor»', 'notify(): “I think I am your predecessor”') },
  PING: { layer: 'chord', baseBytes: 16, purpose: tr('check_predecessor(): comprueba que el predecesor sigue vivo', 'check_predecessor(): checks the predecessor is still alive') },
  PONG: { layer: 'chord', baseBytes: 16, purpose: tr('Respuesta al PING', 'Reply to PING') },
  LEAVE: { layer: 'chord', baseBytes: 48, perItemBytes: 40, purpose: tr('Salida ordenada: indica a los vecinos quién lo sustituye', 'Graceful leave: tells the neighbours who replaces it') },
  TX: { layer: 'blockchain', baseBytes: 230, purpose: tr('Transacción firmada que se difunde a todos los peers', 'Signed transaction broadcast to every peer') },
  INV: { layer: 'blockchain', baseBytes: 44, purpose: tr('Anuncia el hash de un bloque nuevo', 'Announces the hash of a new block') },
  GETDATA: { layer: 'blockchain', baseBytes: 44, purpose: tr('Pide el bloque anunciado', 'Requests the announced block') },
  BLOCK: { layer: 'blockchain', baseBytes: 96, perItemBytes: 230, purpose: tr('Bloque completo: cabecera de 80 bytes y transacciones', 'Full block: 80-byte header and transactions') },
  HTTP_POST_TX: { layer: 'http3', baseBytes: 290, lightClientEnd: 'from', purpose: tr('BLKacademica envía una transacción a su peer: POST /tx', 'BLKacademica sends a transaction to its peer: POST /tx') },
  HTTP_RESPONSE: { layer: 'http3', baseBytes: 60, lightClientEnd: 'to', purpose: tr('Respuesta HTTP/3 del peer: 202 Accepted, 400 (firma inválida), 409 (doble gasto) o 422 (nonce o saldo)', 'HTTP/3 answer from the peer: 202 Accepted, 400 (invalid signature), 409 (double spend) or 422 (nonce or balance)') },
  QUIC_INITIAL: { layer: 'quic', baseBytes: 1200, purpose: tr('Primer paquete QUIC: ClientHello de TLS 1.3 (relleno hasta 1200 bytes)', 'First QUIC packet: TLS 1.3 ClientHello (padded to 1200 bytes)') },
  QUIC_HANDSHAKE: { layer: 'quic', baseBytes: 1200, purpose: tr('ServerHello, certificado y Finished: la conexión queda lista en 1 RTT', 'ServerHello, certificate and Finished: the connection is ready in 1 RTT') }
};

export const CATEGORY_BY_TYPE = {
  GET_PREDECESSOR: 'maintenance', PREDECESSOR_REPLY: 'maintenance', NOTIFY: 'maintenance', PING: 'maintenance', PONG: 'maintenance',
  LEAVE: 'membership', TX: 'blockchain', INV: 'blockchain', GETDATA: 'blockchain', BLOCK: 'blockchain',
  HTTP_POST_TX: 'client', HTTP_RESPONSE: 'client', QUIC_INITIAL: 'transport', QUIC_HANDSHAKE: 'transport'
};

// Lookups that keep the finger tables fresh are maintenance; the others (joins, user lookups) are shown as lookups
export function categorizeMessage(type, payload) {
  if (type === 'FIND_SUCCESSOR' || type === 'SUCCESSOR_FOUND') {
    const purpose = payload?.purpose ?? payload?.lookupPurpose;
    if (purpose === 'finger') return MESSAGE_CATEGORIES.MAINTENANCE;
    if (purpose === 'join') return MESSAGE_CATEGORIES.MEMBERSHIP;
    return MESSAGE_CATEGORIES.LOOKUP;
  }
  return CATEGORY_BY_TYPE[type] || MESSAGE_CATEGORIES.MAINTENANCE;
}

export function payloadBytes(type, itemCount = 0) {
  const definition = MESSAGE_TYPES[type];
  return definition.baseBytes + (definition.perItemBytes || 0) * itemCount;
}

// IPv6 (40) + UDP (8) + QUIC short header (1 + 8 connection ID + 2 packet number) + STREAM frame (3) + AEAD tag (16)
export const TRANSPORT_OVERHEAD_BYTES = 40 + 8 + 11 + 3 + 16;
export const LONG_HEADER_OVERHEAD_BYTES = 40 + 8 + 26;
