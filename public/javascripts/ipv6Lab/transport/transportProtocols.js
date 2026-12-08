import { tr } from '../../i18n/language.js';

export const PATH_RECOVERY = { MULTIHOMING: 'multihoming', MIGRATION: 'migration', ROUTING: 'routing' };

export const TRANSPORT_PROTOCOLS = {
  sctp: {
    label: 'SCTP',
    isReliable: true,
    hasIndependentStreams: true,
    pathRecovery: PATH_RECOVERY.MULTIHOMING,
    roundTripsBeforeData: tr('1 RTT (datos ya en COOKIE-ECHO)', '1 RTT (data already in COOKIE-ECHO)'),
    handshake: [
      { from: 'client', message: 'INIT', detail: tr('Etiqueta de verificación y direcciones IPv6 del extremo A', 'Verification tag and IPv6 addresses of endpoint A') },
      { from: 'server', message: 'INIT-ACK', detail: tr('Cookie de estado firmada: el servidor aún no reserva memoria', 'Signed state cookie: the server does not reserve memory yet') },
      { from: 'client', message: 'COOKIE-ECHO', detail: tr('Devuelve la cookie (resiste ataques de inundación tipo SYN flood)', 'Returns the cookie (resists SYN-flood style attacks)') },
      { from: 'server', message: 'COOKIE-ACK', detail: tr('Asociación establecida con dos caminos', 'Association established with two paths') }
    ],
    properties: [tr('Multihoming: varios caminos por asociación y failover automático', 'Multihoming: several paths per association and automatic failover'), tr('Multi-streaming: una pérdida solo frena su propio flujo', 'Multi-streaming: a loss only holds back its own flow'), tr('Orientado a mensajes y fiable', 'Message-oriented and reliable'), tr('Lo usan NGAP, Diameter o SIGTRAN', 'Used by NGAP, Diameter or SIGTRAN')]
  },
  tcp: {
    label: 'TCP',
    isReliable: true,
    hasIndependentStreams: false,
    pathRecovery: PATH_RECOVERY.ROUTING,
    roundTripsBeforeData: tr('1 RTT (2 con TLS 1.3)', '1 RTT (2 with TLS 1.3)'),
    handshake: [
      { from: 'client', message: 'SYN', detail: tr('Número de secuencia inicial', 'Initial sequence number') },
      { from: 'server', message: 'SYN-ACK', detail: tr('Reserva estado y responde', 'Reserves state and replies') },
      { from: 'client', message: 'ACK', detail: tr('Conexión establecida (un solo camino)', 'Connection established (a single path)') }
    ],
    properties: [tr('Un único camino: si cae, depende de que el IGP reconverja', 'A single path: if it fails, it depends on the IGP reconverging'), tr('Un único flujo de bytes ordenado: una pérdida bloquea todo (HOL)', 'A single ordered byte stream: one loss blocks everything (HOL)'), tr('Fiable, con control de congestión', 'Reliable, with congestion control'), tr('Lo usan OpenFlow, Kubernetes, gNMI o HTTP/2', 'Used by OpenFlow, Kubernetes, gNMI or HTTP/2')]
  },
  quic: {
    label: 'QUIC',
    isReliable: true,
    hasIndependentStreams: true,
    pathRecovery: PATH_RECOVERY.MIGRATION,
    roundTripsBeforeData: tr('1 RTT con TLS incluido (0 al reanudar)', '1 RTT with TLS included (0 when resuming)'),
    handshake: [
      { from: 'client', message: 'Initial: ClientHello', detail: tr('TLS 1.3 viaja dentro de QUIC junto a los parámetros de transporte y el Connection ID', 'TLS 1.3 travels inside QUIC together with the transport parameters and the Connection ID') },
      { from: 'server', message: 'Initial + Handshake', detail: tr('ServerHello, certificado y Finished: claves negociadas en el mismo viaje', 'ServerHello, certificate and Finished: keys negotiated in the same trip') },
      { from: 'client', message: tr('Handshake Finished + datos 1-RTT', 'Handshake Finished + 1-RTT data'), detail: tr('Los datos van cifrados desde el primer RTT; al reanudar pueden ir en 0-RTT', 'Data is encrypted from the first RTT; when resuming it can go in 0-RTT') }
    ],
    properties: [
      tr('Va sobre UDP 443: los middleboxes lo dejan pasar y se implementa en el espacio de usuario', 'Runs over UDP 443: middleboxes let it through and it is implemented in user space'),
      tr('Streams independientes: una pérdida solo frena su propio stream, como SCTP', 'Independent streams: a loss only holds back its own stream, like SCTP'),
      tr('Migración de conexión: el Connection ID sobrevive a un cambio de camino o de dirección (WiFi → 5G)', 'Connection migration: the Connection ID survives a change of path or address (WiFi → 5G)'),
      tr('Cifrado obligatorio, también de casi toda la cabecera de transporte', 'Mandatory encryption, including almost all of the transport header'),
      tr('Lo usan HTTP/3, el vídeo de YouTube o DNS sobre QUIC', 'Used by HTTP/3, YouTube video or DNS over QUIC')
    ]
  },
  udp: {
    label: 'UDP',
    isReliable: false,
    hasIndependentStreams: true,
    pathRecovery: PATH_RECOVERY.ROUTING,
    roundTripsBeforeData: tr('0 (sin negociación)', '0 (no handshake)'),
    handshake: [],
    properties: [tr('Sin conexión ni negociación previa', 'No connection or prior handshake'), tr('Sin retransmisiones: lo perdido se pierde', 'No retransmissions: what is lost stays lost'), tr('Sin control de congestión propio (la aplicación decide)', 'No congestion control of its own (the application decides)'), tr('Lo usan GTP-U, PFCP, RTP o QUIC', 'Used by GTP-U, PFCP, RTP or QUIC')]
  }
};

export const TRANSPORT_STREAMS = [
  { id: 0, label: tr('Señalización', 'Signalling'), color: '#1B2A3A', messagesPerRound: 1 },
  { id: 1, label: tr('Voz', 'Voice'), color: '#E4572E', messagesPerRound: 2 },
  { id: 2, label: tr('Vídeo', 'Video'), color: '#7B4FD6', messagesPerRound: 4 }
];

export const SEGMENT_STATUSES = {
  DELIVERED: 'delivered',
  BLOCKED: 'blocked',
  LOST: 'lost',
  RETRANSMITTED: 'retransmitted'
};
