import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { QUEUE_DISCIPLINES } from '../engine/queueModel.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';

export const RESOURCE_KINDS = { LINK: 'link', ACCESS: 'access' };

export const DISCIPLINE_DESCRIPTIONS = {
  [QUEUE_DISCIPLINES.RESERVATION]: {
    label: 'Reserva por slice con préstamo',
    explanation: 'Cada slice tiene garantizada su cuota. Lo que una slice no usa se presta a las que necesitan más y se recupera en cuanto lo pide.'
  },
  [QUEUE_DISCIPLINES.PRIORITY]: {
    label: 'Prioridad estricta por DSCP',
    explanation: 'No hay reserva: se atiende primero URLLC, después eMBB, mMTC y best effort. Las slices de abajo pueden quedarse sin capacidad.'
  },
  [QUEUE_DISCIPLINES.FIFO]: {
    label: 'Cola única FIFO',
    explanation: 'Sin aislamiento: todas las slices esperan en la misma cola y sufren el mismo retardo y las mismas pérdidas.'
  }
};

// The most utilised working link is where slicing matters most, so it is the default focus
export function findBusiestLinkId(snapshot) {
  let busiestLinkId = null;
  let highestUtilization = -1;
  for (const [linkId, link] of Object.entries(snapshot.links)) {
    if (link.isUp && link.utilization > highestUtilization) {
      highestUtilization = link.utilization;
      busiestLinkId = linkId;
    }
  }
  return busiestLinkId;
}

function describeNode(nodesById, nodeId) {
  const node = nodesById.get(nodeId);
  return node ? node.label : nodeId;
}

function buildLinkView(linkId, snapshot, nodesById, linksById) {
  const linkSnapshot = snapshot.links[linkId];
  const link = linksById.get(linkId);
  if (!linkSnapshot || !link) {
    return null;
  }
  return {
    kind: RESOURCE_KINDS.LINK,
    id: linkId,
    title: `Enlace ${describeNode(nodesById, link.source)} – ${describeNode(nodesById, link.target)}`,
    shortTitle: `${describeNode(nodesById, link.source)}–${describeNode(nodesById, link.target)}`,
    capacityMbps: linkSnapshot.capacityMbps,
    utilization: linkSnapshot.utilization,
    isUp: linkSnapshot.isUp,
    discipline: linkSnapshot.discipline,
    occupancyBySlice: linkSnapshot.occupancyBySlice,
    shareSource: 'Las cuotas de los enlaces se cambian en la tabla de la pestaña Slices.',
    technologyNote: null
  };
}

function buildAccessView(accessId, snapshot, nodesById) {
  const accessSnapshot = snapshot.accesses[accessId];
  const accessNode = nodesById.get(accessId);
  if (!accessSnapshot || !accessNode) {
    return null;
  }
  const technology = ACCESS_TECHNOLOGIES[accessNode.accessTechnology];
  const isFiveG = accessNode.accessTechnology === '5g';
  return {
    kind: RESOURCE_KINDS.ACCESS,
    id: accessId,
    title: `${accessNode.label} · acceso ${technology.label}`,
    shortTitle: accessNode.label,
    capacityMbps: accessSnapshot.capacityMbps,
    utilization: accessSnapshot.utilization,
    isUp: true,
    discipline: accessSnapshot.discipline,
    occupancyBySlice: accessSnapshot.occupancyBySlice,
    shareSource: isFiveG
      ? 'En 5G la cuota es el reparto de bloques de recursos radio (PRB) de la RAN: se cambia en el editor de red.'
      : 'Este acceso usa las mismas cuotas que el núcleo (tabla de la pestaña Slices).',
    technologyNote: technology.isolationNote
  };
}

export function buildResourceView({ resource, snapshot, nodesById, linksById }) {
  if (!resource || !snapshot) {
    return null;
  }
  const view =
    resource.kind === RESOURCE_KINDS.ACCESS ? buildAccessView(resource.id, snapshot, nodesById) : buildLinkView(resource.id, snapshot, nodesById, linksById);
  return view ? { ...view, slices: getSlicePlanView(snapshot.settings.slicePlan).slices } : null;
}
