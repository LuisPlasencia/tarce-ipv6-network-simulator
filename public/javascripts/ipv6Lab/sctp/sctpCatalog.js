import { tr } from '../../i18n/language.js';

// SCTP (RFC 9260) as used by NGAP between a gNB and the AMF (3GPP TS 38.412: port 38412, PPID 60,
// stream 0 for signalling not tied to a terminal, other streams for per-UE signalling)
export const NGAP_PORT = 38412;
export const NGAP_PAYLOAD_PROTOCOL_IDENTIFIER = 60;
export const GNB_EPHEMERAL_PORT = 38412;
export const ADVERTISED_RECEIVER_WINDOW = 106496;

export const ASSOCIATION_STATES = {
  CLOSED: 'closed',
  COOKIE_WAIT: 'cookie-wait',
  COOKIE_ECHOED: 'cookie-echoed',
  ESTABLISHED: 'established',
  SHUTDOWN_PENDING: 'shutdown-pending',
  SHUTDOWN_SENT: 'shutdown-sent'
};

export const ASSOCIATION_STATE_LABELS = {
  closed: 'CLOSED',
  'cookie-wait': 'COOKIE-WAIT',
  'cookie-echoed': 'COOKIE-ECHOED',
  established: 'ESTABLISHED',
  'shutdown-pending': 'SHUTDOWN-PENDING',
  'shutdown-sent': 'SHUTDOWN-SENT'
};

export const ASSOCIATION_STATE_ORDER = ['closed', 'cookie-wait', 'cookie-echoed', 'established', 'shutdown-pending', 'shutdown-sent'];

export const CHUNK_TYPES = {
  DATA: { code: 0, label: 'DATA', color: '#2B6CB0' },
  INIT: { code: 1, label: 'INIT', color: '#E4572E' },
  INIT_ACK: { code: 2, label: 'INIT-ACK', color: '#E4572E' },
  SACK: { code: 3, label: 'SACK', color: '#5F6B78' },
  HEARTBEAT: { code: 4, label: 'HEARTBEAT', color: '#C2185B' },
  HEARTBEAT_ACK: { code: 5, label: 'HEARTBEAT-ACK', color: '#C2185B' },
  SHUTDOWN: { code: 7, label: 'SHUTDOWN', color: '#8D6E63' },
  SHUTDOWN_ACK: { code: 8, label: 'SHUTDOWN-ACK', color: '#8D6E63' },
  COOKIE_ECHO: { code: 10, label: 'COOKIE-ECHO', color: '#E4572E' },
  COOKIE_ACK: { code: 11, label: 'COOKIE-ACK', color: '#E4572E' },
  SHUTDOWN_COMPLETE: { code: 14, label: 'SHUTDOWN-COMPLETE', color: '#8D6E63' }
};

export const SCTP_STREAMS = [
  { id: 0, label: tr('Stream 0 · gestión del gNB', 'Stream 0 · gNB management'), color: '#2B6CB0' },
  { id: 1, label: tr('Stream 1 · terminal UE 1', 'Stream 1 · terminal UE 1'), color: '#7B4FD6' },
  { id: 2, label: tr('Stream 2 · terminal UE 2', 'Stream 2 · terminal UE 2'), color: '#2A9D8F' }
];

export const STREAM_COLOR_BY_ID = Object.fromEntries(SCTP_STREAMS.map((stream) => [stream.id, stream.color]));

// Messages the gNB sends on each stream, in order, and what the AMF answers on the same stream
export const NGAP_MESSAGES_BY_STREAM = {
  0: ['RAN CONFIGURATION UPDATE'],
  1: ['INITIAL UE MESSAGE', 'UPLINK NAS TRANSPORT', 'PDU SESSION RESOURCE SETUP RESPONSE', 'UE CONTEXT RELEASE COMPLETE'],
  2: ['INITIAL UE MESSAGE', 'UPLINK NAS TRANSPORT', 'PDU SESSION RESOURCE SETUP RESPONSE', 'UE CONTEXT RELEASE COMPLETE']
};

export const NGAP_RESPONSES = {
  'NG SETUP REQUEST': 'NG SETUP RESPONSE',
  'RAN CONFIGURATION UPDATE': 'RAN CONFIGURATION UPDATE ACKNOWLEDGE',
  'INITIAL UE MESSAGE': 'DOWNLINK NAS TRANSPORT',
  'UPLINK NAS TRANSPORT': 'PDU SESSION RESOURCE SETUP REQUEST'
};

export const NGAP_MESSAGE_BYTES = {
  'NG SETUP REQUEST': 120,
  'NG SETUP RESPONSE': 96,
  'RAN CONFIGURATION UPDATE': 64,
  'RAN CONFIGURATION UPDATE ACKNOWLEDGE': 24,
  'INITIAL UE MESSAGE': 88,
  'DOWNLINK NAS TRANSPORT': 72,
  'UPLINK NAS TRANSPORT': 72,
  'PDU SESSION RESOURCE SETUP REQUEST': 160,
  'PDU SESSION RESOURCE SETUP RESPONSE': 64,
  'UE CONTEXT RELEASE COMPLETE': 32
};

// Timers in ticks (one tick = one one-way trip). RFC 9260 suggests Path.Max.Retrans = 5 and RTO.Max = 60 s;
// smaller values make the failover visible in a few seconds
export const INITIAL_RETRANSMISSION_TIMEOUT_TICKS = 3;
export const MAXIMUM_RETRANSMISSION_TIMEOUT_TICKS = 6;
export const PATH_MAXIMUM_RETRANSMISSIONS = 2;
export const HEARTBEAT_INTERVAL_TICKS = 6;
export const FAST_RETRANSMIT_MISS_INDICATIONS = 3;
export const MAXIMUM_CHUNKS_PER_PACKET = 3;
export const COMMON_HEADER_BYTES = 12;
export const IPV6_HEADER_BYTES = 40;
