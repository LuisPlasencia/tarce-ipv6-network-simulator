import { tr } from '../../i18n/language.js';

// Didactic assignment of applications to slices: real 5G carries voice with 5QI 1 inside the operator's voice service;
// here it goes to URLLC to make the low-latency requirement visible.
export const TRAFFIC_TYPES = [
  {
    id: 'video',
    label: tr('Vídeo (streaming)', 'Video (streaming)'),
    shortLabel: tr('Vídeo', 'Video'),
    sliceId: 'embb',
    packetBytes: 1400,
    direction: 'downstream',
    transport: { name: 'QUIC', layer4: 'UDP', port: 443 },
    application: tr('HTTP/3 · segmento DASH', 'HTTP/3 · DASH segment'),
    samplePayload: tr('Segmento DASH de 4 s · 1080p · 6 Mbps', '4 s DASH segment · 1080p · 6 Mbps')
  },
  {
    id: 'voice',
    label: tr('Voz y videoconferencia', 'Voice and video calls'),
    shortLabel: tr('Voz', 'Voice'),
    sliceId: 'urllc',
    packetBytes: 200,
    direction: 'both',
    transport: { name: 'RTP', layer4: 'UDP', port: 5004 },
    application: 'SRTP · Opus 20 ms',
    samplePayload: tr('RTP PT=111 (Opus) · seq 48213 · 20 ms de audio cifrado', 'RTP PT=111 (Opus) · seq 48213 · 20 ms of encrypted audio')
  },
  {
    id: 'iot',
    label: tr('IoT (telemetría JSON)', 'IoT (JSON telemetry)'),
    shortLabel: 'IoT',
    sliceId: 'mmtc',
    packetBytes: 120,
    direction: 'upstream',
    transport: { name: 'CoAP', layer4: 'UDP', port: 5683 },
    application: tr('CoAP POST /telemetria', 'CoAP POST /telemetry'),
    samplePayload: tr('{"sensor":"temp-17","valor":21.4,"unidad":"C"}', '{"sensor":"temp-17","value":21.4,"unit":"C"}')
  },
  {
    id: 'messaging',
    label: tr('Mensajería (texto/JSON)', 'Messaging (text/JSON)'),
    shortLabel: tr('Mensajes', 'Messages'),
    sliceId: 'default',
    packetBytes: 600,
    direction: 'both',
    transport: { name: 'HTTPS', layer4: 'TCP', port: 443 },
    application: 'HTTP/2 · application/json',
    samplePayload: tr('{"de":"ana","texto":"¿Llegas a las 18:00?"}', '{"from":"ana","text":"Are you coming at 18:00?"}')
  }
];

export const TRAFFIC_TYPE_BY_ID = Object.fromEntries(TRAFFIC_TYPES.map((trafficType) => [trafficType.id, trafficType]));

export function createZeroDemand() {
  return Object.fromEntries(TRAFFIC_TYPES.map((trafficType) => [trafficType.id, 0]));
}
