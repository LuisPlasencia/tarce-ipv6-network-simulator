export const IMAGE_PULL_BANDWIDTH_MBPS = 800;

// Container images that the zero-touch orchestrator can deploy on routers (Docker Engine on the router, scheduled by Kubernetes)
export const MICROSERVICES = {
  'upf-edge': {
    label: 'UPF de borde (5GC)',
    shortLabel: 'UPF',
    color: '#E4572E',
    sliceId: 'urllc',
    cpuMillicores: 1000,
    memoryMiB: 1024,
    imageSizeMB: 180,
    startupSeconds: 3,
    purpose: 'Ancla las sesiones 5G en el router de borde y evita el viaje hasta el núcleo central.'
  },
  'video-cache': {
    label: 'Caché de vídeo (CDN)',
    shortLabel: 'CDN',
    color: '#7B4FD6',
    sliceId: 'embb',
    cpuMillicores: 1500,
    memoryMiB: 4096,
    imageSizeMB: 350,
    startupSeconds: 4,
    cacheHitRatio: 0.4,
    purpose: 'Sirve desde el router los segmentos de vídeo más pedidos: alivia el núcleo (≈40 % de aciertos).'
  },
  'iot-gateway': {
    label: 'Pasarela IoT',
    shortLabel: 'IoT',
    color: '#2A9D8F',
    sliceId: 'mmtc',
    cpuMillicores: 500,
    memoryMiB: 512,
    imageSizeMB: 90,
    startupSeconds: 2,
    aggregationRatio: 0.6,
    purpose: 'Agrega y comprime la telemetría: envía menos bytes hacia el centro de datos.'
  },
  telemetry: {
    label: 'Agente de telemetría',
    shortLabel: 'TEL',
    color: '#5F6B78',
    sliceId: null,
    cpuMillicores: 100,
    memoryMiB: 128,
    imageSizeMB: 40,
    startupSeconds: 1,
    purpose: 'Exporta contadores de colas y enlaces por gNMI al controlador (DaemonSet en todos los routers).'
  }
};

// Pods of the management cluster in the cloud: they are drawn but not scheduled on routers
export const CLOUD_PODS = [
  { id: 'sdn-controller', label: 'Controlador SDN', shortLabel: 'SDN', color: '#1B2A3A' },
  { id: 'orchestration-agent', label: 'Agente GenIA de orquestación', shortLabel: 'IA·O', color: '#B23A8A' },
  { id: 'qos-agent', label: 'Agente GenIA de slicing y QoS', shortLabel: 'IA·Q', color: '#B23A8A' },
  { id: 'traffic-engineering-agent', label: 'Agente GenIA de encaminamiento', shortLabel: 'IA·TE', color: '#B23A8A' },
  { id: 'amf', label: 'AMF (5GC)', shortLabel: 'AMF', color: '#E4572E' },
  { id: 'smf', label: 'SMF (5GC)', shortLabel: 'SMF', color: '#E4572E' },
  { id: 'nssf', label: 'NSSF (5GC)', shortLabel: 'NSSF', color: '#E4572E' },
  { id: 'image-registry', label: 'Registro de imágenes', shortLabel: 'REG', color: '#326CE5' }
];

export const POD_STATES = {
  PENDING: 'pending',
  PULLING: 'pulling',
  STARTING: 'starting',
  RUNNING: 'running',
  CRASHED: 'crashed',
  TERMINATING: 'terminating'
};

export const POD_STATE_LABELS = {
  pending: 'Pendiente',
  pulling: 'Descargando imagen',
  starting: 'Arrancando',
  running: 'En ejecución',
  crashed: 'Caído',
  terminating: 'Terminando'
};
