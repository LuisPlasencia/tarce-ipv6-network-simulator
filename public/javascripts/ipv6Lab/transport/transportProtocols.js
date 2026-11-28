export const PATH_RECOVERY = { MULTIHOMING: 'multihoming', MIGRATION: 'migration', ROUTING: 'routing' };

export const TRANSPORT_PROTOCOLS = {
  sctp: {
    label: 'SCTP',
    isReliable: true,
    hasIndependentStreams: true,
    pathRecovery: PATH_RECOVERY.MULTIHOMING,
    roundTripsBeforeData: '1 RTT (datos ya en COOKIE-ECHO)',
    handshake: [
      { from: 'client', message: 'INIT', detail: 'Etiqueta de verificación y direcciones IPv6 del extremo A' },
      { from: 'server', message: 'INIT-ACK', detail: 'Cookie de estado firmada: el servidor aún no reserva memoria' },
      { from: 'client', message: 'COOKIE-ECHO', detail: 'Devuelve la cookie (resiste ataques de inundación tipo SYN flood)' },
      { from: 'server', message: 'COOKIE-ACK', detail: 'Asociación establecida con dos caminos' }
    ],
    properties: ['Multihoming: varios caminos por asociación y failover automático', 'Multi-streaming: una pérdida solo frena su propio flujo', 'Orientado a mensajes y fiable', 'Lo usan NGAP, Diameter o SIGTRAN']
  },
  tcp: {
    label: 'TCP',
    isReliable: true,
    hasIndependentStreams: false,
    pathRecovery: PATH_RECOVERY.ROUTING,
    roundTripsBeforeData: '1 RTT (2 con TLS 1.3)',
    handshake: [
      { from: 'client', message: 'SYN', detail: 'Número de secuencia inicial' },
      { from: 'server', message: 'SYN-ACK', detail: 'Reserva estado y responde' },
      { from: 'client', message: 'ACK', detail: 'Conexión establecida (un solo camino)' }
    ],
    properties: ['Un único camino: si cae, depende de que el IGP reconverja', 'Un único flujo de bytes ordenado: una pérdida bloquea todo (HOL)', 'Fiable, con control de congestión', 'Lo usan OpenFlow, Kubernetes, gNMI o HTTP/2']
  },
  quic: {
    label: 'QUIC',
    isReliable: true,
    hasIndependentStreams: true,
    pathRecovery: PATH_RECOVERY.MIGRATION,
    roundTripsBeforeData: '1 RTT con TLS incluido (0 al reanudar)',
    handshake: [
      { from: 'client', message: 'Initial: ClientHello', detail: 'TLS 1.3 viaja dentro de QUIC junto a los parámetros de transporte y el Connection ID' },
      { from: 'server', message: 'Initial + Handshake', detail: 'ServerHello, certificado y Finished: claves negociadas en el mismo viaje' },
      { from: 'client', message: 'Handshake Finished + datos 1-RTT', detail: 'Los datos van cifrados desde el primer RTT; al reanudar pueden ir en 0-RTT' }
    ],
    properties: [
      'Va sobre UDP 443: los middleboxes lo dejan pasar y se implementa en el espacio de usuario',
      'Streams independientes: una pérdida solo frena su propio stream, como SCTP',
      'Migración de conexión: el Connection ID sobrevive a un cambio de camino o de dirección (WiFi → 5G)',
      'Cifrado obligatorio, también de casi toda la cabecera de transporte',
      'Lo usan HTTP/3, el vídeo de YouTube o DNS sobre QUIC'
    ]
  },
  udp: {
    label: 'UDP',
    isReliable: false,
    hasIndependentStreams: true,
    pathRecovery: PATH_RECOVERY.ROUTING,
    roundTripsBeforeData: '0 (sin negociación)',
    handshake: [],
    properties: ['Sin conexión ni negociación previa', 'Sin retransmisiones: lo perdido se pierde', 'Sin control de congestión propio (la aplicación decide)', 'Lo usan GTP-U, PFCP, RTP o QUIC']
  }
};

export const TRANSPORT_STREAMS = [
  { id: 0, label: 'Señalización', color: '#1B2A3A', messagesPerRound: 1 },
  { id: 1, label: 'Voz', color: '#E4572E', messagesPerRound: 2 },
  { id: 2, label: 'Vídeo', color: '#7B4FD6', messagesPerRound: 4 }
];

export const SEGMENT_STATUSES = {
  DELIVERED: 'delivered',
  BLOCKED: 'blocked',
  LOST: 'lost',
  RETRANSMITTED: 'retransmitted'
};
