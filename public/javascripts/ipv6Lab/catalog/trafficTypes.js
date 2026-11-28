// Didactic assignment of applications to slices: real 5G carries voice with 5QI 1 inside the operator's voice service;
// here it goes to URLLC to make the low-latency requirement visible.
export const TRAFFIC_TYPES = [
  {
    id: 'video',
    label: 'Vídeo (streaming)',
    shortLabel: 'Vídeo',
    sliceId: 'embb',
    packetBytes: 1400,
    direction: 'downstream',
    transport: { name: 'QUIC', layer4: 'UDP', port: 443 },
    application: 'HTTP/3 · segmento DASH',
    samplePayload: 'Segmento DASH de 4 s · 1080p · 6 Mbps'
  },
  {
    id: 'voice',
    label: 'Voz y videoconferencia',
    shortLabel: 'Voz',
    sliceId: 'urllc',
    packetBytes: 200,
    direction: 'both',
    transport: { name: 'RTP', layer4: 'UDP', port: 5004 },
    application: 'SRTP · Opus 20 ms',
    samplePayload: 'RTP PT=111 (Opus) · seq 48213 · 20 ms de audio cifrado'
  },
  {
    id: 'iot',
    label: 'IoT (telemetría JSON)',
    shortLabel: 'IoT',
    sliceId: 'mmtc',
    packetBytes: 120,
    direction: 'upstream',
    transport: { name: 'CoAP', layer4: 'UDP', port: 5683 },
    application: 'CoAP POST /telemetria',
    samplePayload: '{"sensor":"temp-17","valor":21.4,"unidad":"C"}'
  },
  {
    id: 'messaging',
    label: 'Mensajería (texto/JSON)',
    shortLabel: 'Mensajes',
    sliceId: 'default',
    packetBytes: 600,
    direction: 'both',
    transport: { name: 'HTTPS', layer4: 'TCP', port: 443 },
    application: 'HTTP/2 · application/json',
    samplePayload: '{"de":"ana","texto":"¿Llegas a las 18:00?"}'
  }
];

export const TRAFFIC_TYPE_BY_ID = Object.fromEntries(TRAFFIC_TYPES.map((trafficType) => [trafficType.id, trafficType]));

export function createZeroDemand() {
  return Object.fromEntries(TRAFFIC_TYPES.map((trafficType) => [trafficType.id, 0]));
}
