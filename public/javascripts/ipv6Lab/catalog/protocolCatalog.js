export const PLANES = { CONTROL: 'control', USER: 'user' };

// Control plane protocols and the transport each one runs over
export const CONTROL_PROTOCOLS = {
  openflow: {
    label: 'OpenFlow 1.3',
    transport: 'TCP 6653 (TLS)',
    layer4: 'TCP',
    color: '#1B2A3A',
    description: 'Controlador SDN ↔ routers: tablas de flujo, colas y medidores por slice.'
  },
  ngap: {
    label: 'NGAP (N2)',
    transport: 'SCTP 38412',
    layer4: 'SCTP',
    color: '#E4572E',
    description: 'gNB ↔ AMF: registro del nodo radio y sesiones PDU por slice.'
  },
  sctp: {
    label: 'SCTP (transporte)',
    transport: 'SCTP',
    layer4: 'SCTP',
    color: '#F08A5D',
    description: 'Mensajes propios del transporte: HEARTBEAT para vigilar los caminos de la asociación multihomed.'
  },
  pfcp: {
    label: 'PFCP (N4)',
    transport: 'UDP 8805',
    layer4: 'UDP',
    color: '#B5651D',
    description: 'SMF ↔ UPF: reglas de detección y reenvío de cada sesión.'
  },
  kubernetes: {
    label: 'API de Kubernetes',
    transport: 'HTTPS · TCP 6443',
    layer4: 'TCP',
    color: '#326CE5',
    description: 'Orquestador ↔ kubelet del router: crear, arrancar y retirar contenedores.'
  },
  gnmi: {
    label: 'gNMI',
    transport: 'gRPC/HTTP2 · TCP 9339',
    layer4: 'TCP',
    color: '#5F6B78',
    description: 'Telemetría en streaming de colas y enlaces hacia la nube.'
  }
};

export const USER_PLANE_ENCAPSULATIONS = {
  gtpu: { label: 'GTP-U (N3)', transport: 'UDP 2152', description: 'Túnel del plano de usuario entre gNB y UPF.' }
};

// Lanes of the signalling ladder diagram
export const CONTROL_ROLES = {
  agent: 'Agentes IA',
  controller: 'Controlador SDN',
  orchestrator: 'Kubernetes',
  core5g: '5GC (AMF/SMF)',
  router: 'Routers',
  gnb: 'gNB (5G)'
};
