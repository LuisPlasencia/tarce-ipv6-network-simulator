import { TRAFFIC_TYPE_BY_ID } from '../catalog/trafficTypes.js';
import { SLICE_BY_ID } from '../catalog/sliceCatalog.js';
import { buildFlowHops, buildHeaderStack } from '../inspection/headerStackBuilder.js';

function formatNumber(value) {
  return value === null ? '—' : value.toFixed(1).replace('.', ',');
}

// Follows one flow hop by hop and shows its header stack, like a protocol analyser
export class PacketDissectorPanel {
  constructor({ flowSelect, hopList, routeSummary, layersContainer }) {
    this.flowSelect = flowSelect;
    this.hopList = hopList;
    this.routeSummary = routeSummary;
    this.layersContainer = layersContainer;
    this.selectedHopId = null;
    this.latestSnapshot = null;
    this.nodesById = new Map();
    this.flowSelect.addEventListener('change', () => {
      this.selectedHopId = null;
      this.render();
    });
  }

  update(snapshot, nodesById) {
    this.latestSnapshot = snapshot;
    this.nodesById = nodesById;
    const previousFlowId = this.flowSelect.value;
    const options = snapshot.flows.map((flow) => {
      const accessNode = nodesById.get(flow.accessId);
      return new Option(`${accessNode ? accessNode.label : flow.accessId} · ${TRAFFIC_TYPE_BY_ID[flow.trafficTypeId].label}`, flow.id, false, flow.id === previousFlowId);
    });
    const currentIds = [...this.flowSelect.options].map((option) => option.value).join();
    if (currentIds !== options.map((option) => option.value).join()) {
      this.flowSelect.replaceChildren(...options);
    }
    this.render();
  }

  // Shows the header stack of a flow on the hop between two nodes, in either direction
  selectFlowHop(flowId, fromNodeId, toNodeId) {
    const flow = this.latestSnapshot ? this.latestSnapshot.flows.find((candidate) => candidate.id === flowId) : null;
    if (!flow) {
      return;
    }
    this.flowSelect.value = flowId;
    const linkIndex = flow.nodeIds.findIndex((nodeId, index) => {
      const nextNodeId = flow.nodeIds[index + 1];
      return (nodeId === fromNodeId && nextNodeId === toNodeId) || (nodeId === toNodeId && nextNodeId === fromNodeId);
    });
    this.selectedHopId = linkIndex >= 0 ? `link-${linkIndex}` : null;
    this.render();
  }

  render() {
    if (!this.latestSnapshot) {
      return;
    }
    const flow = this.latestSnapshot.flows.find((candidate) => candidate.id === this.flowSelect.value);
    if (!flow || flow.nodeIds.length === 0) {
      this.routeSummary.textContent = flow ? 'Este flujo no tiene ruta: algún enlace necesario está caído.' : '';
      this.hopList.replaceChildren();
      this.layersContainer.replaceChildren();
      return;
    }
    const slice = SLICE_BY_ID[flow.sliceId];
    this.routeSummary.textContent =
      `Slice ${slice.label} · ${flow.algorithmLabel} · latencia ${formatNumber(flow.latencyMs)} ms · ` +
      `pérdidas ${flow.lossPercent.toFixed(2).replace('.', ',')} %${flow.appRouterId ? ` · pasa por una aplicación de red en ${flow.appRouterId}` : ''}`;
    const hops = buildFlowHops(flow, this.nodesById);
    if (!hops.some((hop) => hop.id === this.selectedHopId)) {
      this.selectedHopId = hops[0].id;
    }
    this.hopList.replaceChildren(
      ...hops.map((hop) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tool-button hop-button';
        button.textContent = hop.label;
        button.setAttribute('aria-pressed', String(hop.id === this.selectedHopId));
        button.addEventListener('click', () => {
          this.selectedHopId = hop.id;
          this.render();
        });
        return button;
      })
    );
    const hop = hops.find((candidate) => candidate.id === this.selectedHopId);
    const layers = buildHeaderStack({
      flow,
      hop,
      nodesById: this.nodesById,
      settings: this.latestSnapshot.settings,
      accessSnapshot: this.latestSnapshot.accesses[flow.accessId]
    });
    this.layersContainer.replaceChildren(
      ...layers.map((layer) => {
        const details = document.createElement('details');
        details.className = 'header-layer';
        details.open = true;
        const summary = document.createElement('summary');
        summary.textContent = layer.title;
        const table = document.createElement('table');
        table.className = 'data-table compact-table';
        for (const headerField of layer.fields) {
          const row = document.createElement('tr');
          const nameCell = document.createElement('th');
          nameCell.scope = 'row';
          nameCell.textContent = headerField.name;
          const valueCell = document.createElement('td');
          valueCell.className = 'header-value';
          valueCell.textContent = headerField.value;
          const noteCell = document.createElement('td');
          noteCell.className = 'header-note';
          noteCell.textContent = headerField.note;
          row.append(nameCell, valueCell, noteCell);
          table.appendChild(row);
        }
        details.append(summary, table);
        return details;
      })
    );
  }
}
