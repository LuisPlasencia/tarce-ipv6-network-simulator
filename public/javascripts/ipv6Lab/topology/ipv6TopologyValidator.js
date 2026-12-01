import { ValidationReport, describeNode } from '../../topology/validationReport.js';
import { findUnreachableNodeIds } from '../../topology/graphConnectivity.js';
import { isValidIpv6Address, isValidIpv6Prefix, ipv6PrefixesOverlap } from '../addressing/ipv6Addressing.js';
import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import { SLICES } from '../catalog/sliceCatalog.js';

const SHARE_TOTAL_PERCENT = 100;

function validateRoles(definition, report, requiresCloud) {
  const cloudNodes = definition.nodes.filter((node) => node.type === 'cloud');
  if (cloudNodes.length === 0 && requiresCloud) {
    report.addError('Falta la nube: sin ella no hay controlador SDN, orquestador ni agentes.');
  } else if (cloudNodes.length > 1) {
    report.addError('Solo puede haber una nube.', cloudNodes[1].id);
  }
  if (!definition.nodes.some((node) => node.type === 'router')) {
    report.addError('La red necesita al menos un router.');
  }
  if (!definition.nodes.some((node) => node.type === 'server')) {
    report.addError('Falta una red de datos (DN) a la que envíe el tráfico.');
  }
  if (!definition.nodes.some((node) => node.type === 'access')) {
    report.addWarning('No hay redes de acceso: no se generará tráfico.');
  }
  for (const cloudNode of cloudNodes) {
    if (definition.links.some((link) => link.source === cloudNode.id || link.target === cloudNode.id)) {
      report.addError('La nube se comunica por canales de control, no por enlaces de datos: quita sus enlaces.', cloudNode.id);
    }
  }
}

function validateRouters(definition, report) {
  const seenLoopbacks = new Map();
  const seenLocators = new Map();
  for (const router of definition.nodes.filter((node) => node.type === 'router')) {
    if (!isValidIpv6Address(router.loopback)) {
      report.addError(`${describeNode(router)} tiene una dirección loopback IPv6 no válida.`, router.id);
    } else if (seenLoopbacks.has(router.loopback)) {
      report.addError(`${describeNode(router)} repite la loopback de ${describeNode(seenLoopbacks.get(router.loopback))}.`, router.id);
    } else {
      seenLoopbacks.set(router.loopback, router);
    }
    if (!isValidIpv6Prefix(router.srv6Locator)) {
      report.addError(`${describeNode(router)} tiene un localizador SRv6 no válido (formato prefijo/longitud, entre /16 y /64).`, router.id);
    } else if (seenLocators.has(router.srv6Locator)) {
      report.addError(`${describeNode(router)} repite el localizador SRv6 de ${describeNode(seenLocators.get(router.srv6Locator))}.`, router.id);
    } else {
      seenLocators.set(router.srv6Locator, router);
    }
    if (!(router.cpuMillicores > 0) || !(router.memoryMiB > 0)) {
      report.addError(`${describeNode(router)} necesita CPU y memoria mayores que 0 para ejecutar contenedores.`, router.id);
    }
  }
}

function validatePrefixes(definition, report) {
  const nodesWithPrefix = definition.nodes.filter((node) => node.type === 'access' || node.type === 'server');
  const validNodes = [];
  for (const node of nodesWithPrefix) {
    if (!isValidIpv6Prefix(node.prefix)) {
      report.addError(`${describeNode(node)} tiene un prefijo IPv6 no válido (por ejemplo 2001:db8:a1::/48).`, node.id);
      continue;
    }
    const overlappingNode = validNodes.find((otherNode) => ipv6PrefixesOverlap(otherNode.prefix, node.prefix));
    if (overlappingNode) {
      report.addError(`El prefijo de ${describeNode(node)} se solapa con el de ${describeNode(overlappingNode)}.`, node.id);
    }
    validNodes.push(node);
  }
}

function validateAccessNetworks(definition, report) {
  const routerIds = new Set(definition.nodes.filter((node) => node.type === 'router').map((node) => node.id));
  for (const access of definition.nodes.filter((node) => node.type === 'access')) {
    if (!ACCESS_TECHNOLOGIES[access.accessTechnology]) {
      report.addError(`${describeNode(access)} tiene una tecnología desconocida.`, access.id);
      continue;
    }
    const isAttachedToRouter = definition.links.some(
      (link) =>
        (link.source === access.id && routerIds.has(link.target)) || (link.target === access.id && routerIds.has(link.source))
    );
    if (!isAttachedToRouter) {
      report.addError(`${describeNode(access)} debe conectarse directamente a un router (su router de borde).`, access.id);
    }
    if (!(access.capacityMbps > 0)) {
      report.addError(`${describeNode(access)} necesita una capacidad mayor que 0 Mbps.`, access.id);
    }
    const demands = TRAFFIC_TYPES.map((trafficType) => access.demandMbpsByType[trafficType.id]);
    if (demands.some((demand) => !(demand >= 0))) {
      report.addError(`${describeNode(access)} tiene un tráfico ofrecido negativo o vacío.`, access.id);
    }
    if (access.fiveG) {
      const shareTotal = SLICES.reduce((total, slice) => total + (Number(access.fiveG.prbSharePercentBySlice[slice.id]) || 0), 0);
      if (Math.abs(shareTotal - SHARE_TOTAL_PERCENT) > 0.5) {
        report.addWarning(`Las cuotas de PRB de ${describeNode(access)} suman ${shareTotal} %; se reescalarán al 100 %.`, access.id);
      }
    }
  }
}

function validateLinks(definition, report) {
  for (const link of definition.links) {
    const linkName = `El enlace ${link.source} ↔ ${link.target}`;
    if (!(link.latencyMs >= 0)) {
      report.addError(`${linkName} necesita una latencia de 0 ms o más.`, link.id);
    }
    if (!(link.bandwidthMbps > 0)) {
      report.addError(`${linkName} necesita un ancho de banda mayor que 0 Mbps.`, link.id);
    }
    if (!(link.lossRate >= 0 && link.lossRate < 1)) {
      report.addError(`${linkName} necesita una tasa de pérdida entre 0 y 1 (sin llegar a 1).`, link.id);
    }
  }
}

function validateDataPlaneConnectivity(definition, report) {
  const dataNodes = definition.nodes.filter((node) => node.type !== 'cloud');
  for (const nodeId of findUnreachableNodeIds(dataNodes, definition.links)) {
    report.addError(`${describeNode(dataNodes.find((node) => node.id === nodeId))} no está conectado con el resto de la red.`, nodeId);
  }
}

// Levels without SDN or containers can do without the cloud
export function validateIpv6Topology(definition, { requiresCloud = true } = {}) {
  const report = new ValidationReport();
  validateRoles(definition, report, requiresCloud);
  validateRouters(definition, report);
  validatePrefixes(definition, report);
  validateAccessNetworks(definition, report);
  validateLinks(definition, report);
  validateDataPlaneConnectivity(definition, report);
  return report;
}
