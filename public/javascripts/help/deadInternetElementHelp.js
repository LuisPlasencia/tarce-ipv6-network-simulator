import { ACCESS_TECHNOLOGIES, SERVER_SERVICES } from '../topology/networkCatalog.js';
import { TRAFFIC_CLASS_BY_ID } from '../shared/trafficClasses.js';
import { tr } from '../i18n/language.js';

const ACCESS_EXPLANATIONS = {
  ftth: { explanation: tr('Acceso por fibra óptica hasta el hogar: mucha capacidad y poca latencia.', 'Optical fibre access to the home: plenty of capacity and little latency.'), chapter: 3 },
  '5g': { explanation: tr('Acceso móvil por radio 5G: más latencia y algo más de pérdida que la fibra.', 'Mobile access over 5G radio: more latency and somewhat more loss than fibre.'), chapter: 3 },
  wifi: { explanation: tr('Acceso inalámbrico de corto alcance compartido por varias estaciones.', 'Short-range wireless access shared by several stations.'), chapter: 3 },
  lpwan: { explanation: tr('Red de largo alcance y bajo consumo para sensores: muy poco caudal.', 'Long-range, low-power network for sensors: very little throughput.'), chapter: 3 },
  datacenter: { explanation: tr('Centro de datos: enlaces muy rápidos. Aquí se ejecutan los bots y los agentes de IA generativa.', 'Data centre: very fast links. This is where bots and generative AI agents run.'), chapter: 2 }
};

const SERVER_EXPLANATIONS = {
  web: tr('Responde páginas web (unos 60 KB). Lo piden personas y bots.', 'Serves web pages (about 60 KB). Requested by people and bots.'),
  social: tr('Plataforma social: guarda las publicaciones y responde el feed. Mide qué parte del contenido es sintético.', 'Social platform: stores posts and serves the feed. It measures how much of the content is synthetic.'),
  video: tr('Sirve fragmentos de vídeo de unos 4 segundos (1,5 MB): pocos mensajes, muchos bytes.', 'Serves video segments of about 4 seconds (1.5 MB): few messages, many bytes.'),
  iot: tr('Recibe la telemetría de los sensores (unos 200 B cada 5 s).', 'Receives sensor telemetry (about 200 B every 5 s).')
};

// Tooltip content for the nodes of the dead Internet graph
export function describeDeadInternetNode(node) {
  if (node.type === 'router') {
    return {
      title: `Router ${node.label}`,
      fullName: node.ip ? tr(`dirección ${node.ip}`, `address ${node.ip}`) : '',
      explanation: tr('Reenvía cada paquete por el camino de menor latencia hacia su destino (Dijkstra).', 'Forwards each packet along the lowest-latency path to its destination (Dijkstra).'),
      chapter: 1
    };
  }
  if (node.type === 'access') {
    const technology = ACCESS_TECHNOLOGIES[node.accessTechnology];
    const help = ACCESS_EXPLANATIONS[node.accessTechnology] || { explanation: tr('Red de acceso.', 'Access network.'), chapter: 3 };
    const agents = (node.hostedAgentClasses || []).map((classId) => (TRAFFIC_CLASS_BY_ID[classId] ? TRAFFIC_CLASS_BY_ID[classId].label : classId));
    return {
      title: node.label,
      fullName: tr(`acceso ${technology ? technology.label : ''} · subred ${node.subnet || ''}`, `${technology ? technology.label : ''} access · subnet ${node.subnet || ''}`),
      explanation: help.explanation,
      details: agents.length > 0 ? [tr(`Aloja: ${agents.join(', ')}.`, `Hosts: ${agents.join(', ')}.`)] : [],
      chapter: help.chapter
    };
  }
  if (node.type === 'server') {
    const service = SERVER_SERVICES[node.service];
    return {
      title: node.label,
      fullName: node.ip ? tr(`servidor · ${node.ip}`, `server · ${node.ip}`) : tr('servidor', 'server'),
      explanation: SERVER_EXPLANATIONS[node.service] || tr('Servidor de contenido.', 'Content server.'),
      details: service ? [tr(`Lo usan: ${service.usedBy}.`, `Used by: ${service.usedBy}.`)] : [],
      chapter: 2
    };
  }
  return null;
}
