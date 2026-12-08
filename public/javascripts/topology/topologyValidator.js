import { isValidIpv4, isValidCidr, subnetsOverlap, isAddressInSubnet, getAgentCapacity } from './ipAddressing.js';
import { SERVER_SERVICES } from './networkCatalog.js';
import { TRAFFIC_CLASSES } from '../shared/trafficClasses.js';
import { DEFAULT_TRAFFIC_PROFILE } from '../shared/trafficProfile.js';
import { ValidationReport, describeNode } from './validationReport.js';
import { findUnreachableNodeIds } from './graphConnectivity.js';
import { tr } from '../i18n/language.js';

const SERVICE_REQUIRED_BY_CLASS = {
  'human-mobile': ['web', 'social'],
  'human-desktop': ['web', 'social'],
  bot: ['web', 'social'],
  genai: ['social'],
  sensor: ['iot']
};

function formatAgentCount(agentCount) {
  return `${agentCount} ${agentCount === 1 ? tr('agente', 'agent') : tr('agentes', 'agents')}`;
}

function validateAddresses(definition, report) {
  const nodeByAddress = new Map();
  const accessNodes = definition.nodes.filter((node) => node.type === 'access');

  for (const node of definition.nodes.filter((candidate) => candidate.type !== 'access')) {
    if (!isValidIpv4(node.ip)) {
      report.addError(tr(`${describeNode(node)} tiene una IP no válida: "${node.ip || ''}".`, `${describeNode(node)} has an invalid IP: "${node.ip || ''}".`), node.id);
      continue;
    }
    if (nodeByAddress.has(node.ip)) {
      report.addError(tr(`${describeNode(node)} repite la IP ${node.ip} de ${describeNode(nodeByAddress.get(node.ip))}.`, `${describeNode(node)} repeats the IP ${node.ip} of ${describeNode(nodeByAddress.get(node.ip))}.`), node.id);
    }
    nodeByAddress.set(node.ip, node);
  }

  const validAccessNodes = [];
  for (const accessNode of accessNodes) {
    if (!isValidCidr(accessNode.subnet)) {
      report.addError(tr(`${describeNode(accessNode)} tiene una subred no válida: "${accessNode.subnet || ''}" (formato a.b.c.d/n, n entre 8 y 30).`, `${describeNode(accessNode)} has an invalid subnet: "${accessNode.subnet || ''}" (format a.b.c.d/n, n between 8 and 30).`), accessNode.id);
      continue;
    }
    for (const otherAccessNode of validAccessNodes) {
      if (subnetsOverlap(accessNode.subnet, otherAccessNode.subnet)) {
        report.addError(tr(`La subred de ${describeNode(accessNode)} se solapa con la de ${describeNode(otherAccessNode)}.`, `The subnet of ${describeNode(accessNode)} overlaps with that of ${describeNode(otherAccessNode)}.`), accessNode.id);
      }
    }
    for (const [address, node] of nodeByAddress) {
      if (isAddressInSubnet(address, accessNode.subnet)) {
        report.addError(tr(`La IP de ${describeNode(node)} cae dentro de la subred de ${describeNode(accessNode)}.`, `The IP of ${describeNode(node)} falls inside the subnet of ${describeNode(accessNode)}.`), node.id);
      }
    }
    validAccessNodes.push(accessNode);
  }
}

function validateLinks(definition, report) {
  for (const link of definition.links) {
    const linkName = tr(`El enlace ${link.source} ↔ ${link.target}`, `The link ${link.source} ↔ ${link.target}`);
    if (!(link.latencyMs > 0)) {
      report.addError(tr(`${linkName} necesita una latencia mayor que 0 ms.`, `${linkName} needs a latency greater than 0 ms.`), link.id);
    }
    if (!(link.bandwidthMbps > 0)) {
      report.addError(tr(`${linkName} necesita un ancho de banda mayor que 0 Mbps.`, `${linkName} needs a bandwidth greater than 0 Mbps.`), link.id);
    }
    if (!(link.lossRate >= 0 && link.lossRate < 1)) {
      report.addError(tr(`${linkName} necesita una tasa de pérdida entre 0 y 1 (sin llegar a 1).`, `${linkName} needs a loss rate between 0 and 1 (below 1).`), link.id);
    }
  }
}

function validateConnectivity(definition, report) {
  if (definition.nodes.length === 0) {
    report.addError(tr('La red está vacía.', 'The network is empty.'));
    return;
  }
  for (const nodeId of findUnreachableNodeIds(definition.nodes, definition.links)) {
    const node = definition.nodes.find((candidate) => candidate.id === nodeId);
    report.addError(tr(`${describeNode(node)} no está conectado con el resto de la red.`, `${describeNode(node)} is not connected to the rest of the network.`), node.id);
  }
}

// Mirrors the round-robin placement of the agent factory to detect subnets that cannot hold their agents
function validatePopulation(definition, populationByClass, report) {
  const accessNodes = definition.nodes.filter((node) => node.type === 'access');
  const assignedAgentsByNodeId = new Map(accessNodes.map((node) => [node.id, 0]));
  const offeredServices = new Set(definition.nodes.filter((node) => node.type === 'server').map((node) => node.service));

  for (const accessNode of accessNodes) {
    if ((accessNode.hostedAgentClasses || []).length === 0) {
      report.addWarning(tr(`${describeNode(accessNode)} no aloja ningún tipo de agente.`, `${describeNode(accessNode)} does not host any agent type.`), accessNode.id);
    }
  }

  for (const trafficClass of TRAFFIC_CLASSES) {
    const agentCount = populationByClass[trafficClass.id] || 0;
    if (agentCount === 0) {
      continue;
    }
    const hostingNodes = accessNodes.filter((node) => (node.hostedAgentClasses || []).includes(trafficClass.id));
    if (hostingNodes.length === 0) {
      report.addWarning(tr(`Ninguna red de acceso aloja "${trafficClass.label}": ${formatAgentCount(agentCount)} no participarán.`, `No access network hosts "${trafficClass.label}": ${formatAgentCount(agentCount)} will not take part.`));
      continue;
    }
    for (let agentIndex = 0; agentIndex < agentCount; agentIndex++) {
      const hostingNode = hostingNodes[agentIndex % hostingNodes.length];
      assignedAgentsByNodeId.set(hostingNode.id, assignedAgentsByNodeId.get(hostingNode.id) + 1);
    }
    const missingServices = SERVICE_REQUIRED_BY_CLASS[trafficClass.id].filter((service) => !offeredServices.has(service));
    if (missingServices.length === SERVICE_REQUIRED_BY_CLASS[trafficClass.id].length) {
      const serviceNames = missingServices.map((service) => SERVER_SERVICES[service].label).join(tr(' o ', ' or '));
      report.addWarning(tr(`No hay ${serviceNames}: "${trafficClass.label}" no generará tráfico.`, `There is no ${serviceNames}: "${trafficClass.label}" will not generate traffic.`));
    }
  }

  for (const accessNode of accessNodes) {
    if (!isValidCidr(accessNode.subnet)) {
      continue;
    }
    const assignedAgents = assignedAgentsByNodeId.get(accessNode.id);
    const capacity = getAgentCapacity(accessNode.subnet);
    if (assignedAgents > capacity) {
      report.addError(tr(`La subred de ${describeNode(accessNode)} admite ${formatAgentCount(capacity)} y se le asignan ${assignedAgents}.`, `The subnet of ${describeNode(accessNode)} fits ${formatAgentCount(capacity)} and ${assignedAgents} are assigned to it.`), accessNode.id);
    }
  }
}

function validateVideoService(definition, trafficProfile, report) {
  const videoShares = Object.values(trafficProfile.videoRequestShareByGroup);
  const hasVideoServer = definition.nodes.some((node) => node.type === 'server' && node.service === 'video');
  if (!hasVideoServer && videoShares.some((share) => share > 0)) {
    report.addWarning(tr(`No hay ${SERVER_SERVICES.video.label}: no se generará tráfico de vídeo.`, `There is no ${SERVER_SERVICES.video.label}: no video traffic will be generated.`));
  }
}

export function validateTopology(definition, populationByClass = {}, trafficProfile = DEFAULT_TRAFFIC_PROFILE) {
  const report = new ValidationReport();
  validateAddresses(definition, report);
  validateLinks(definition, report);
  validateConnectivity(definition, report);
  validatePopulation(definition, populationByClass, report);
  validateVideoService(definition, trafficProfile, report);
  return report;
}
