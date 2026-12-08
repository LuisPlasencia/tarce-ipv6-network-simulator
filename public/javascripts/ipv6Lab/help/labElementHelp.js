import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { MICROSERVICES, CLOUD_PODS, POD_STATE_LABELS } from '../catalog/microserviceCatalog.js';
import { tr } from '../../i18n/language.js';

const ACCESS_EXPLANATIONS = {
  ftth: tr('Fibra hasta el hogar (GPON). La OLT reserva capacidad por servicio con T-CONT: aislamiento fuerte.', 'Fibre to the home (GPON). The OLT reserves capacity per service with T-CONTs: strong isolation.'),
  xdsl: tr('Par de cobre (VDSL2). Separa servicios por VLAN y prioriza con 802.1p, pero no reserva capacidad.', 'Copper pair (VDSL2). It separates services by VLAN and prioritises with 802.1p, but does not reserve capacity.'),
  wifi: tr('Medio compartido (WiFi 6). La contienda resta capacidad; WMM prioriza la voz, pero no aísla.', 'Shared medium (WiFi 6). Contention takes away capacity; WMM prioritises voice, but does not isolate.'),
  '5g': tr('Radio 5G. La estación base (gNB) puede reservar bloques de recursos (PRB) por slice y llevar el tráfico al UPF por un túnel GTP-U.', '5G radio. The base station (gNB) can reserve resource blocks (PRB) per slice and carry traffic to the UPF through a GTP-U tunnel.')
};

const CLOUD_POD_EXPLANATIONS = {
  'sdn-controller': tr('Programa los routers por OpenFlow: tablas de flujo y medidores de cada slice.', 'Programs the routers over OpenFlow: flow tables and meters for each slice.'),
  'orchestration-agent': tr('Agente zero-touch que decide qué contenedores desplegar o retirar.', 'Zero-touch agent that decides which containers to deploy or remove.'),
  'qos-agent': tr('Agente zero-touch que activa el slicing y reequilibra las cuotas.', 'Zero-touch agent that turns slicing on and rebalances the shares.'),
  'traffic-engineering-agent': tr('Agente zero-touch que activa Flex-Algo para la slice de baja latencia.', 'Zero-touch agent that turns on Flex-Algo for the low-latency slice.'),
  'rule-engine': tr('Evalúa las reglas del orquestador del nivel 5 y despliega, escala o retira contenedores.', 'Evaluates the level 5 orchestrator rules and deploys, scales or removes containers.'),
  amf: tr('Núcleo 5G: registra los terminales y recibe la señalización NGAP de la gNB.', '5G core: registers terminals and receives NGAP signalling from the gNB.'),
  smf: tr('Núcleo 5G: gestiona las sesiones PDU y programa los UPF con PFCP.', '5G core: manages PDU sessions and programs the UPFs with PFCP.'),
  nssf: tr('Núcleo 5G: decide qué slices puede usar cada terminal.', '5G core: decides which slices each terminal may use.'),
  'image-registry': tr('Guarda las imágenes de contenedor que los routers descargan al desplegar.', 'Stores the container images the routers pull when deploying.')
};

// Tooltip content for the nodes of the IPv6 lab graph
export function describeLabNode(node) {
  if (node.type === 'router') {
    return {
      title: `Router ${node.label}`,
      fullName: tr(`${node.cpuMillicores} m de CPU · ${node.memoryMiB} MiB`, `${node.cpuMillicores} m of CPU · ${node.memoryMiB} MiB`),
      explanation: tr('Reenvía por prefijo más largo, aplica la cola de cada slice y, si tiene recursos, ejecuta contenedores como nodo de Kubernetes.', 'Forwards by longest prefix, applies each slice\'s queue and, if it has resources, runs containers as a Kubernetes node.'),
      chapter: 5
    };
  }
  if (node.type === 'access') {
    const technology = ACCESS_TECHNOLOGIES[node.accessTechnology];
    return {
      title: node.label,
      fullName: tr(`acceso ${technology ? technology.label : ''} · ${node.capacityMbps} Mbps`, `${technology ? technology.label : ''} access · ${node.capacityMbps} Mbps`),
      explanation: ACCESS_EXPLANATIONS[node.accessTechnology] || tr('Red de acceso.', 'Access network.'),
      chapter: 3
    };
  }
  if (node.type === 'server') {
    return {
      title: node.label,
      fullName: node.prefix ? tr(`red de datos · ${node.prefix}`, `data network · ${node.prefix}`) : tr('red de datos', 'data network'),
      explanation: tr('Destino del tráfico (DN): Internet, una CDN o un servicio. Se identifica por su prefijo IPv6.', 'The destination of the traffic (DN): the Internet, a CDN or a service. It is identified by its IPv6 prefix.'),
      chapter: 7
    };
  }
  if (node.type === 'cloud') {
    return {
      title: node.label,
      fullName: tr('nube del operador', 'operator cloud'),
      explanation: tr('Ejecuta el controlador SDN, el núcleo 5G (AMF, SMF, NSSF), el registro de imágenes y, según el nivel, los agentes o el motor de reglas.', 'Runs the SDN controller, the 5G core (AMF, SMF, NSSF), the image registry and, depending on the level, the agents or the rule engine.'),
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
      ? { title: cloudPod.label, fullName: tr('pod de la nube', 'cloud pod'), explanation: CLOUD_POD_EXPLANATIONS[cloudPod.id] || '', chapter: 10 }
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
      tr(`Pide ${image.cpuMillicores} m de CPU y ${image.memoryMiB} MiB.${image.capacityMbpsPerReplica ? ` Cada réplica atiende hasta ${image.capacityMbpsPerReplica} Mbps.` : ''}`, `Requests ${image.cpuMillicores} m of CPU and ${image.memoryMiB} MiB.${image.capacityMbpsPerReplica ? ` Each replica serves up to ${image.capacityMbpsPerReplica} Mbps.` : ''}`),
      ...(parameterText ? [parameterText] : [])
    ],
    chapter: 10
  };
}
