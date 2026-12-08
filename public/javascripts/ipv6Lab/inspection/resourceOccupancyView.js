import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { QUEUE_DISCIPLINES } from '../engine/queueModel.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { tr } from '../../i18n/language.js';

export const RESOURCE_KINDS = { LINK: 'link', ACCESS: 'access' };

export const DISCIPLINE_DESCRIPTIONS = {
  [QUEUE_DISCIPLINES.RESERVATION]: {
    label: tr('Reserva por slice con préstamo', 'Per-slice reservation with lending'),
    explanation: tr('Cada slice tiene garantizada su cuota. Lo que una slice no usa se presta a las que necesitan más y se recupera en cuanto lo pide.', 'Each slice is guaranteed its share. What a slice does not use is lent to those that need more and is taken back as soon as it asks for it.')
  },
  [QUEUE_DISCIPLINES.PRIORITY]: {
    label: tr('Prioridad estricta por DSCP', 'Strict priority by DSCP'),
    explanation: tr('No hay reserva: se atiende primero URLLC, después eMBB, mMTC y best effort. Las slices de abajo pueden quedarse sin capacidad.', 'There is no reservation: URLLC is served first, then eMBB, mMTC and best effort. The lower slices can be left without capacity.')
  },
  [QUEUE_DISCIPLINES.FIFO]: {
    label: tr('Cola única FIFO', 'Single FIFO queue'),
    explanation: tr('Sin aislamiento: todas las slices esperan en la misma cola y sufren el mismo retardo y las mismas pérdidas.', 'No isolation: every slice waits in the same queue and suffers the same delay and the same losses.')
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
    title: tr(`Enlace ${describeNode(nodesById, link.source)} – ${describeNode(nodesById, link.target)}`, `Link ${describeNode(nodesById, link.source)} – ${describeNode(nodesById, link.target)}`),
    shortTitle: `${describeNode(nodesById, link.source)}–${describeNode(nodesById, link.target)}`,
    capacityMbps: linkSnapshot.capacityMbps,
    utilization: linkSnapshot.utilization,
    isUp: linkSnapshot.isUp,
    discipline: linkSnapshot.discipline,
    occupancyBySlice: linkSnapshot.occupancyBySlice,
    shareSource: tr('Las cuotas de los enlaces se cambian en la tabla de la pestaña Slices.', 'Link shares are changed in the table on the Slices tab.'),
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
    title: tr(`${accessNode.label} · acceso ${technology.label}`, `${accessNode.label} · ${technology.label} access`),
    shortTitle: accessNode.label,
    capacityMbps: accessSnapshot.capacityMbps,
    utilization: accessSnapshot.utilization,
    isUp: true,
    discipline: accessSnapshot.discipline,
    occupancyBySlice: accessSnapshot.occupancyBySlice,
    shareSource: isFiveG
      ? tr('En 5G la cuota es el reparto de bloques de recursos radio (PRB) de la RAN: se cambia en el editor de red.', 'In 5G the share is the split of RAN radio resource blocks (PRB): it is changed in the network editor.')
      : tr('Este acceso usa las mismas cuotas que el núcleo (tabla de la pestaña Slices).', 'This access uses the same shares as the core (table on the Slices tab).'),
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
