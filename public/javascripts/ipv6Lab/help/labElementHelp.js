import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { MICROSERVICES, CLOUD_PODS, POD_STATE_LABELS } from '../catalog/microserviceCatalog.js';

const ACCESS_EXPLANATIONS = {
  ftth: 'Fibra hasta el hogar (GPON). La OLT reserva capacidad por servicio con T-CONT: aislamiento fuerte.',
  xdsl: 'Par de cobre (VDSL2). Separa servicios por VLAN y prioriza con 802.1p, pero no reserva capacidad.',
  wifi: 'Medio compartido (WiFi 6). La contienda resta capacidad; WMM prioriza la voz, pero no aísla.',
  '5g': 'Radio 5G. La estación base (gNB) puede reservar bloques de recursos (PRB) por slice y llevar el tráfico al UPF por un túnel GTP-U.'
};

const CLOUD_POD_EXPLANATIONS = {
  'sdn-controller': 'Programa los routers por OpenFlow: tablas de flujo y medidores de cada slice.',
  'orchestration-agent': 'Agente zero-touch que decide qué contenedores desplegar o retirar.',
  'qos-agent': 'Agente zero-touch que activa el slicing y reequilibra las cuotas.',
  'traffic-engineering-agent': 'Agente zero-touch que activa Flex-Algo para la slice de baja latencia.',
  'rule-engine': 'Evalúa las reglas del orquestador del nivel 5 y despliega, escala o retira contenedores.',
  amf: 'Núcleo 5G: registra los terminales y recibe la señalización NGAP de la gNB.',
  smf: 'Núcleo 5G: gestiona las sesiones PDU y programa los UPF con PFCP.',
  nssf: 'Núcleo 5G: decide qué slices puede usar cada terminal.',
  'image-registry': 'Guarda las imágenes de contenedor que los routers descargan al desplegar.'
};

// Tooltip content for the nodes of the IPv6 lab graph
export function describeLabNode(node) {
  if (node.type === 'router') {
    return {
      title: `Router ${node.label}`,
      fullName: `${node.cpuMillicores} m de CPU · ${node.memoryMiB} MiB`,
      explanation: 'Reenvía por prefijo más largo, aplica la cola de cada slice y, si tiene recursos, ejecuta contenedores como nodo de Kubernetes.',
      chapter: 5
    };
  }
  if (node.type === 'access') {
    const technology = ACCESS_TECHNOLOGIES[node.accessTechnology];
    return {
      title: node.label,
      fullName: `acceso ${technology ? technology.label : ''} · ${node.capacityMbps} Mbps`,
      explanation: ACCESS_EXPLANATIONS[node.accessTechnology] || 'Red de acceso.',
      chapter: 3
    };
  }
  if (node.type === 'server') {
    return {
      title: node.label,
      fullName: node.prefix ? `red de datos · ${node.prefix}` : 'red de datos',
      explanation: 'Destino del tráfico (DN): Internet, una CDN o un servicio. Se identifica por su prefijo IPv6.',
      chapter: 7
    };
  }
  if (node.type === 'cloud') {
    return {
      title: node.label,
      fullName: 'nube del operador',
      explanation: 'Ejecuta el controlador SDN, el núcleo 5G (AMF, SMF, NSSF), el registro de imágenes y, según el nivel, los agentes o el motor de reglas.',
      chapter: 9
    };
  }
  return null;
}

// Tooltip content for a container drawn on the graph: a system pod of the cloud or a pod on a router
export function describeLabPod(podHit) {
  if (podHit.cloudPodId) {
    const cloudPod = CLOUD_PODS.find((candidate) => candidate.id === podHit.cloudPodId);
    return cloudPod
      ? { title: cloudPod.label, fullName: 'pod de la nube', explanation: CLOUD_POD_EXPLANATIONS[cloudPod.id] || '', chapter: 10 }
      : null;
  }
  const image = MICROSERVICES[podHit.imageId];
  if (!image) {
    return null;
  }
  const parameterText = image.parameters.map((parameter) => `${parameter.label}: ${podHit.parameters?.[parameter.id] ?? parameter.defaultValue}`).join(' · ');
  return {
    title: image.label,
    fullName: `${image.image} · ${POD_STATE_LABELS[podHit.state] || podHit.state}`,
    explanation: image.purpose,
    details: [
      `Pide ${image.cpuMillicores} m de CPU y ${image.memoryMiB} MiB.${image.capacityMbpsPerReplica ? ` Cada réplica atiende hasta ${image.capacityMbpsPerReplica} Mbps.` : ''}`,
      ...(parameterText ? [parameterText] : [])
    ],
    chapter: 10
  };
}
