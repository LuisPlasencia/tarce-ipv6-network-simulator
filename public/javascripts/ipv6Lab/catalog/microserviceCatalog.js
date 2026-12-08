import { tr } from '../../i18n/language.js';

export const IMAGE_PULL_BANDWIDTH_MBPS = 800;

// Container images that the zero-touch orchestrator can deploy on routers (Docker Engine on the router, scheduled by Kubernetes)
export const MICROSERVICES = {
  'upf-edge': {
    label: tr('UPF de borde (5GC)', 'Edge UPF (5GC)'),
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
    purpose: tr('Ancla las sesiones 5G en el router de borde y evita el viaje hasta el núcleo central.', 'Anchors 5G sessions on the edge router and avoids the trip to the central core.')
  },
  'video-cache': {
    label: tr('Caché de vídeo (CDN)', 'Video cache (CDN)'),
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
        label: tr('Ratio de aciertos', 'Hit ratio'),
        description: tr('Fracción del vídeo pedido que la caché sirve sin ir al origen.', 'Fraction of requested video the cache serves without going to the origin.'),
        minimum: 0,
        maximum: 0.9,
        step: 0.05,
        defaultValue: 0.4
      }
    ],
    purpose: tr('Sirve desde el router los segmentos de vídeo más pedidos: alivia el núcleo (≈40 % de aciertos).', 'Serves the most requested video segments from the router: relieves the core (≈40 % hits).')
  },
  'iot-gateway': {
    label: tr('Pasarela IoT', 'IoT gateway'),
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
        label: tr('Fracción de bytes que sigue', 'Fraction of bytes forwarded'),
        description: tr('Tras agregar y comprimir, qué parte de los bytes IoT continúa hacia el centro de datos.', 'After aggregating and compressing, how much of the IoT bytes continue to the data centre.'),
        minimum: 0.1,
        maximum: 1,
        step: 0.05,
        defaultValue: 0.6
      }
    ],
    purpose: tr('Agrega y comprime la telemetría: envía menos bytes hacia el centro de datos.', 'Aggregates and compresses telemetry: sends fewer bytes to the data centre.')
  },
  telemetry: {
    label: tr('Agente de telemetría', 'Telemetry agent'),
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
    purpose: tr('Exporta contadores de colas y enlaces por gNMI al controlador (DaemonSet en todos los routers).', 'Exports queue and link counters over gNMI to the controller (DaemonSet on every router).')
  }
};

// Pods of the management cluster in the cloud: they are drawn but not scheduled on routers
export const CLOUD_PODS = [
  { id: 'sdn-controller', label: tr('Controlador SDN', 'SDN controller'), shortLabel: 'SDN', color: '#1B2A3A' },
  { id: 'orchestration-agent', label: tr('Agente GenIA de orquestación', 'GenAI orchestration agent'), shortLabel: tr('IA·O', 'AI·O'), color: '#B23A8A', requires: 'agents' },
  { id: 'qos-agent', label: tr('Agente GenIA de slicing y QoS', 'GenAI slicing and QoS agent'), shortLabel: tr('IA·Q', 'AI·Q'), color: '#B23A8A', requires: 'agents' },
  { id: 'traffic-engineering-agent', label: tr('Agente GenIA de encaminamiento', 'GenAI routing agent'), shortLabel: tr('IA·TE', 'AI·TE'), color: '#B23A8A', requires: 'agents' },
  { id: 'rule-engine', label: tr('Motor de reglas del orquestador', 'Orchestrator rule engine'), shortLabel: tr('REGLAS', 'RULES'), color: '#6A4C93', requires: 'rules' },
  { id: 'amf', label: 'AMF (5GC)', shortLabel: 'AMF', color: '#E4572E' },
  { id: 'smf', label: 'SMF (5GC)', shortLabel: 'SMF', color: '#E4572E' },
  { id: 'nssf', label: 'NSSF (5GC)', shortLabel: 'NSSF', color: '#E4572E' },
  { id: 'image-registry', label: tr('Registro de imágenes', 'Image registry'), shortLabel: 'REG', color: '#326CE5' }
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
  pending: tr('Pendiente', 'Pending'),
  pulling: tr('Descargando imagen', 'Pulling image'),
  starting: tr('Arrancando', 'Starting'),
  running: tr('En ejecución', 'Running'),
  crashed: tr('Caído', 'Crashed'),
  terminating: tr('Terminando', 'Terminating')
};

export const DEPLOYMENT_ORIGINS = {
  SYSTEM: 'system',
  DECLARED: 'declared',
  RULE: 'rule',
  AGENT: 'agent'
};

export const DEPLOYMENT_ORIGIN_LABELS = {
  system: tr('Sistema', 'System'),
  declared: tr('Declarado', 'Declared'),
  rule: tr('Regla', 'Rule'),
  agent: tr('Agente', 'Agent')
};

// Images that people can deploy themselves (telemetry is a system DaemonSet)
export const DEPLOYABLE_IMAGE_IDS = Object.keys(MICROSERVICES).filter((imageId) => !MICROSERVICES[imageId].isSystemImage);

export function createDefaultImageParameters(imageId) {
  return Object.fromEntries(MICROSERVICES[imageId].parameters.map((parameter) => [parameter.id, parameter.defaultValue]));
}

export function findImageIdByReference(imageReference) {
  return Object.keys(MICROSERVICES).find((imageId) => MICROSERVICES[imageId].image === imageReference) || null;
}
