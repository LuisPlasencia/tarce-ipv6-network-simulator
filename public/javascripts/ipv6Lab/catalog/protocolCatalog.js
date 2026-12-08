import { tr } from '../../i18n/language.js';

export const PLANES = { CONTROL: 'control', USER: 'user' };

// Control plane protocols and the transport each one runs over
export const CONTROL_PROTOCOLS = {
  openflow: {
    label: 'OpenFlow 1.3',
    transport: 'TCP 6653 (TLS)',
    layer4: 'TCP',
    color: '#1B2A3A',
    description: tr('Controlador SDN ↔ routers: tablas de flujo, colas y medidores por slice.', 'SDN controller ↔ routers: flow tables, queues and meters per slice.')
  },
  ngap: {
    label: 'NGAP (N2)',
    transport: 'SCTP 38412',
    layer4: 'SCTP',
    color: '#E4572E',
    description: tr('gNB ↔ AMF: registro del nodo radio y sesiones PDU por slice.', 'gNB ↔ AMF: registration of the radio node and PDU sessions per slice.')
  },
  sctp: {
    label: tr('SCTP (transporte)', 'SCTP (transport)'),
    transport: 'SCTP',
    layer4: 'SCTP',
    color: '#F08A5D',
    description: tr('Mensajes propios del transporte: HEARTBEAT para vigilar los caminos de la asociación multihomed.', 'Messages of the transport itself: HEARTBEAT to watch the paths of the multihomed association.')
  },
  pfcp: {
    label: 'PFCP (N4)',
    transport: 'UDP 8805',
    layer4: 'UDP',
    color: '#B5651D',
    description: tr('SMF ↔ UPF: reglas de detección y reenvío de cada sesión.', 'SMF ↔ UPF: detection and forwarding rules of each session.')
  },
  kubernetes: {
    label: tr('API de Kubernetes', 'Kubernetes API'),
    transport: 'HTTPS · TCP 6443',
    layer4: 'TCP',
    color: '#326CE5',
    description: tr('Orquestador ↔ kubelet del router: crear, arrancar y retirar contenedores.', 'Orchestrator ↔ router kubelet: create, start and remove containers.')
  },
  gnmi: {
    label: 'gNMI',
    transport: 'gRPC/HTTP2 · TCP 9339',
    layer4: 'TCP',
    color: '#5F6B78',
    description: tr('Telemetría en streaming de colas y enlaces hacia la nube.', 'Streaming telemetry of queues and links to the cloud.')
  }
};

export const USER_PLANE_ENCAPSULATIONS = {
  gtpu: { label: 'GTP-U (N3)', transport: 'UDP 2152', description: tr('Túnel del plano de usuario entre gNB y UPF.', 'User plane tunnel between gNB and UPF.') }
};

// Lanes of the signalling ladder diagram
export const CONTROL_ROLES = {
  agent: tr('Agentes IA', 'AI agents'),
  controller: tr('Controlador SDN', 'SDN controller'),
  orchestrator: 'Kubernetes',
  core5g: '5GC (AMF/SMF)',
  router: 'Routers',
  gnb: 'gNB (5G)'
};
