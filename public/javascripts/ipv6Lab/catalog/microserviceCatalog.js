export const IMAGE_PULL_BANDWIDTH_MBPS = 800;

// Container images that the zero-touch orchestrator can deploy on routers (Docker Engine on the router, scheduled by Kubernetes)
export const MICROSERVICES = {
  'upf-edge': {
    label: 'UPF de borde (5GC)',
    shortLabel: 'UPF',
    color: '#E4572E',
    sliceId: 'urllc',
    image: 'tarce/upf-edge:1.0',
    cpuMillicores: 1000,
    memoryMiB: 1024,
    imageSizeMB: 180,
    startupSeconds: 3,
    capacityMbpsPerReplica: 2000,
    parameters: [],
    purpose: 'Ancla las sesiones 5G en el router de borde y evita el viaje hasta el núcleo central.'
  },
  'video-cache': {
    label: 'Caché de vídeo (CDN)',
    shortLabel: 'CDN',
    color: '#7B4FD6',
    sliceId: 'embb',
    image: 'tarce/video-cache:1.0',
    cpuMillicores: 1500,
    memoryMiB: 4096,
    imageSizeMB: 350,
    startupSeconds: 4,
    capacityMbpsPerReplica: 400,
    parameters: [
      {
        id: 'cacheHitRatio',
        environmentVariable: 'CACHE_HIT_RATIO',
        label: 'Ratio de aciertos',
        description: 'Fracción del vídeo pedido que la caché sirve sin ir al origen.',
        minimum: 0,
        maximum: 0.9,
        step: 0.05,
        defaultValue: 0.4
      }
    ],
    purpose: 'Sirve desde el router los segmentos de vídeo más pedidos: alivia el núcleo (≈40 % de aciertos).'
  },
  'iot-gateway': {
    label: 'Pasarela IoT',
    shortLabel: 'IoT',
    color: '#2A9D8F',
    sliceId: 'mmtc',
    image: 'tarce/iot-gateway:1.0',
    cpuMillicores: 500,
    memoryMiB: 512,
    imageSizeMB: 90,
    startupSeconds: 2,
    capacityMbpsPerReplica: 150,
    parameters: [
      {
        id: 'aggregationRatio',
        environmentVariable: 'AGGREGATION_RATIO',
        label: 'Fracción de bytes que sigue',
        description: 'Tras agregar y comprimir, qué parte de los bytes IoT continúa hacia el centro de datos.',
        minimum: 0.1,
        maximum: 1,
        step: 0.05,
        defaultValue: 0.6
      }
    ],
    purpose: 'Agrega y comprime la telemetría: envía menos bytes hacia el centro de datos.'
  },
  telemetry: {
    label: 'Agente de telemetría',
    shortLabel: 'TEL',
    color: '#5F6B78',
    sliceId: null,
    image: 'tarce/telemetry:1.0',
    cpuMillicores: 100,
    memoryMiB: 128,
    imageSizeMB: 40,
    startupSeconds: 1,
    capacityMbpsPerReplica: 0,
    parameters: [],
    isSystemImage: true,
    purpose: 'Exporta contadores de colas y enlaces por gNMI al controlador (DaemonSet en todos los routers).'
  }
};

// Pods of the management cluster in the cloud: they are drawn but not scheduled on routers
export const CLOUD_PODS = [
  { id: 'sdn-controller', label: 'Controlador SDN', shortLabel: 'SDN', color: '#1B2A3A' },
  { id: 'orchestration-agent', label: 'Agente GenIA de orquestación', shortLabel: 'IA·O', color: '#B23A8A', requires: 'agents' },
  { id: 'qos-agent', label: 'Agente GenIA de slicing y QoS', shortLabel: 'IA·Q', color: '#B23A8A', requires: 'agents' },
  { id: 'traffic-engineering-agent', label: 'Agente GenIA de encaminamiento', shortLabel: 'IA·TE', color: '#B23A8A', requires: 'agents' },
  { id: 'rule-engine', label: 'Motor de reglas del orquestador', shortLabel: 'REGLAS', color: '#6A4C93', requires: 'rules' },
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

export const DEPLOYMENT_ORIGINS = {
  SYSTEM: 'system',
  DECLARED: 'declared',
  RULE: 'rule',
  AGENT: 'agent'
};

export const DEPLOYMENT_ORIGIN_LABELS = {
  system: 'Sistema',
  declared: 'Declarado',
  rule: 'Regla',
  agent: 'Agente'
};

// Images that people can deploy themselves (telemetry is a system DaemonSet)
export const DEPLOYABLE_IMAGE_IDS = Object.keys(MICROSERVICES).filter((imageId) => !MICROSERVICES[imageId].isSystemImage);

export function createDefaultImageParameters(imageId) {
  return Object.fromEntries(MICROSERVICES[imageId].parameters.map((parameter) => [parameter.id, parameter.defaultValue]));
}

export function findImageIdByReference(imageReference) {
  return Object.keys(MICROSERVICES).find((imageId) => MICROSERVICES[imageId].image === imageReference) || null;
}
