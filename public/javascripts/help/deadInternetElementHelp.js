import { ACCESS_TECHNOLOGIES, SERVER_SERVICES } from '../topology/networkCatalog.js';
import { TRAFFIC_CLASS_BY_ID } from '../shared/trafficClasses.js';

const ACCESS_EXPLANATIONS = {
  ftth: { explanation: 'Acceso por fibra óptica hasta el hogar: mucha capacidad y poca latencia.', chapter: 3 },
  '5g': { explanation: 'Acceso móvil por radio 5G: más latencia y algo más de pérdida que la fibra.', chapter: 3 },
  wifi: { explanation: 'Acceso inalámbrico de corto alcance compartido por varias estaciones.', chapter: 3 },
  lpwan: { explanation: 'Red de largo alcance y bajo consumo para sensores: muy poco caudal.', chapter: 3 },
  datacenter: { explanation: 'Centro de datos: enlaces muy rápidos. Aquí se ejecutan los bots y los agentes de IA generativa.', chapter: 2 }
};

const SERVER_EXPLANATIONS = {
  web: 'Responde páginas web (unos 60 KB). Lo piden personas y bots.',
  social: 'Plataforma social: guarda las publicaciones y responde el feed. Mide qué parte del contenido es sintético.',
  video: 'Sirve fragmentos de vídeo de unos 4 segundos (1,5 MB): pocos mensajes, muchos bytes.',
  iot: 'Recibe la telemetría de los sensores (unos 200 B cada 5 s).'
};

// Tooltip content for the nodes of the dead Internet graph
export function describeDeadInternetNode(node) {
  if (node.type === 'router') {
    return {
      title: `Router ${node.label}`,
      fullName: node.ip ? `dirección ${node.ip}` : '',
      explanation: 'Reenvía cada paquete por el camino de menor latencia hacia su destino (Dijkstra).',
      chapter: 1
    };
  }
  if (node.type === 'access') {
    const technology = ACCESS_TECHNOLOGIES[node.accessTechnology];
    const help = ACCESS_EXPLANATIONS[node.accessTechnology] || { explanation: 'Red de acceso.', chapter: 3 };
    const agents = (node.hostedAgentClasses || []).map((classId) => (TRAFFIC_CLASS_BY_ID[classId] ? TRAFFIC_CLASS_BY_ID[classId].label : classId));
    return {
      title: node.label,
      fullName: `acceso ${technology ? technology.label : ''} · subred ${node.subnet || ''}`,
      explanation: help.explanation,
      details: agents.length > 0 ? [`Aloja: ${agents.join(', ')}.`] : [],
      chapter: help.chapter
    };
  }
  if (node.type === 'server') {
    const service = SERVER_SERVICES[node.service];
    return {
      title: node.label,
      fullName: node.ip ? `servidor · ${node.ip}` : 'servidor',
      explanation: SERVER_EXPLANATIONS[node.service] || 'Servidor de contenido.',
      details: service ? [`Lo usan: ${service.usedBy}.`] : [],
      chapter: 2
    };
  }
  return null;
}
