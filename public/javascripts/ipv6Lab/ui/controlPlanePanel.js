import { CONTROL_PROTOCOLS, CONTROL_ROLES, USER_PLANE_ENCAPSULATIONS } from '../catalog/protocolCatalog.js';
import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { renderSignalingLadder } from './signalingLadder.js';
import { DECIMAL_SEPARATOR, tr } from '../../i18n/language.js';

const LADDER_MESSAGE_COUNT = 12;

function formatBytes(bytes) {
  if (bytes >= 1e9) {
    return `${(bytes / 1e9).toFixed(2)} GB`;
  }
  if (bytes >= 1e6) {
    return `${(bytes / 1e6).toFixed(1)} MB`;
  }
  return `${(bytes / 1e3).toFixed(1)} kB`;
}

function createRow(cells) {
  const row = document.createElement('tr');
  for (const cellText of cells) {
    const cell = document.createElement('td');
    cell.textContent = cellText;
    row.appendChild(cell);
  }
  return row;
}

// Control plane versus user plane: volumes, protocols with their transport, and the latest signalling as a ladder
export class ControlPlanePanel {
  constructor({ summaryElement, controlTableBody, userTableBody, ladderContainer, logList }) {
    this.summaryElement = summaryElement;
    this.controlTableBody = controlTableBody;
    this.ladderContainer = ladderContainer;
    this.logList = logList;
    this.userTableBody = userTableBody;
    this.planSignature = null;
    this.setSlicePlan(null);
  }

  setSlicePlan(slicePlan) {
    const signature = JSON.stringify(slicePlan);
    if (signature === this.planSignature) {
      return;
    }
    this.planSignature = signature;
    const planView = getSlicePlanView(slicePlan);
    this.userTableBody.replaceChildren(
      ...TRAFFIC_TYPES.map((trafficType) => {
        const slice = planView.getSlice(planView.getTrafficSliceId(trafficType.id));
        return createRow([
          trafficType.label,
          trafficType.application,
          tr(`${trafficType.transport.name} sobre ${trafficType.transport.layer4} ${trafficType.transport.port}`, `${trafficType.transport.name} over ${trafficType.transport.layer4} ${trafficType.transport.port}`),
          `${slice.label} · ${slice.dscpName}`
        ]);
      }),
      createRow([tr('Túnel 5G', '5G tunnel'), USER_PLANE_ENCAPSULATIONS.gtpu.label, USER_PLANE_ENCAPSULATIONS.gtpu.transport, tr('Hereda el marcado del paquete interior', 'Inherits the marking of the inner packet')])
    );
  }

  update(controlSnapshot) {
    const { control, user } = controlSnapshot.recentBytesByPlane;
    const total = control + user;
    const controlPercent = total > 0 ? (100 * control) / total : 0;
    this.summaryElement.innerHTML = '<span class="plane-bar"><span class="plane-bar-control"></span></span><span class="plane-text"></span>';
    this.summaryElement.querySelector('.plane-bar-control').style.width = `${Math.max(0.5, controlPercent)}%`;
    this.summaryElement.querySelector('.plane-text').textContent =
      tr(`Últimos ${controlSnapshot.byteWindowSeconds} s: plano de control ${formatBytes(control)} frente a plano de usuario ${formatBytes(user)}. `, `Last ${controlSnapshot.byteWindowSeconds} s: control plane ${formatBytes(control)} versus user plane ${formatBytes(user)}. `) +
      tr(`La señalización es el ${controlPercent.toFixed(4).replace('.', DECIMAL_SEPARATOR)} % de los bytes, pero sin ella no hay rutas, slices ni sesiones.`, `Signalling is ${controlPercent.toFixed(4).replace('.', DECIMAL_SEPARATOR)} % of the bytes, but without it there are no routes, slices or sessions.`);

    this.controlTableBody.replaceChildren(
      ...Object.entries(CONTROL_PROTOCOLS).map(([protocolId, protocol]) => {
        const stats = controlSnapshot.statsByProtocol[protocolId];
        const row = createRow([protocol.label, protocol.transport, String(stats.messages), formatBytes(stats.bytes), protocol.description]);
        row.firstChild.style.color = protocol.color;
        return row;
      })
    );

    const latestMessages = controlSnapshot.recentMessages.slice(-LADDER_MESSAGE_COUNT);
    renderSignalingLadder(this.ladderContainer, {
      lanes: CONTROL_ROLES,
      messages: latestMessages,
      describeMessage: (message) => `${message.message} · ${CONTROL_PROTOCOLS[message.protocolId].transport} · ${message.nodeLabel}`,
      colorOf: (message) => CONTROL_PROTOCOLS[message.protocolId].color
    });
    this.logList.replaceChildren(
      ...[...controlSnapshot.recentMessages].reverse().map((message) => {
        const item = document.createElement('li');
        item.textContent = `${message.time.toFixed(2)} s · ${CONTROL_ROLES[message.fromRole]} → ${CONTROL_ROLES[message.toRole]} · ${CONTROL_PROTOCOLS[message.protocolId].label}: ${message.message}${message.detail ? ` — ${message.detail}` : ''} (${message.bytes} B)`;
        item.style.borderLeftColor = CONTROL_PROTOCOLS[message.protocolId].color;
        return item;
      })
    );
  }
}
