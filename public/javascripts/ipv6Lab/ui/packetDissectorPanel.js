import { TRAFFIC_TYPE_BY_ID } from '../catalog/trafficTypes.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { buildFlowHops, buildHeaderStack, buildHeaderChain } from '../inspection/headerStackBuilder.js';
import { describeHopProcessing } from '../inspection/hopProcessing.js';
import { renderHeaderLayers, renderHeaderChain } from './headerLayerView.js';
import { DECIMAL_SEPARATOR, tr } from '../../i18n/language.js';

function formatNumber(value) {
  return value === null ? '—' : value.toFixed(1).replace('.', DECIMAL_SEPARATOR);
}

// Follows one flow hop by hop and shows its header stack, like a protocol analyser
export class PacketDissectorPanel {
  constructor({ flowSelect, hopList, routeSummary, layersContainer, chainContainer, processingContainer, followButton, onFollowRequested }) {
    this.flowSelect = flowSelect;
    this.hopList = hopList;
    this.routeSummary = routeSummary;
    this.layersContainer = layersContainer;
    this.chainContainer = chainContainer;
    this.processingContainer = processingContainer;
    followButton.addEventListener('click', () => {
      if (this.flowSelect.value) {
        onFollowRequested(this.flowSelect.value);
      }
    });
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
      this.routeSummary.textContent = flow ? tr('Este flujo no tiene ruta: algún enlace necesario está caído.', 'This flow has no route: a link it needs is down.') : '';
      this.hopList.replaceChildren();
      this.layersContainer.replaceChildren();
      this.chainContainer.replaceChildren();
      this.processingContainer.replaceChildren();
      return;
    }
    const slice = getSlicePlanView(this.latestSnapshot.settings.slicePlan).getSlice(flow.sliceId);
    this.routeSummary.textContent =
      tr(`Slice ${slice.label} · ${flow.algorithmLabel} · latencia ${formatNumber(flow.latencyMs)} ms · `, `Slice ${slice.label} · ${flow.algorithmLabel} · latency ${formatNumber(flow.latencyMs)} ms · `) +
      tr(`pérdidas ${flow.lossPercent.toFixed(2).replace('.', DECIMAL_SEPARATOR)} %${flow.appRouterId ? ` · pasa por una aplicación de red en ${flow.appRouterId}` : ''}`, `loss ${flow.lossPercent.toFixed(2).replace('.', DECIMAL_SEPARATOR)} %${flow.appRouterId ? ` · goes through a network application on ${flow.appRouterId}` : ''}`);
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
    this.layersContainer.replaceChildren(...renderHeaderLayers(layers));
    this.chainContainer.replaceChildren(renderHeaderChain(buildHeaderChain({ flow, settings: this.latestSnapshot.settings })));
    this.renderProcessing(flow, hop);
  }

  renderProcessing(flow, hop) {
    const processing = describeHopProcessing({
      flow,
      hop,
      nodesById: this.nodesById,
      settings: this.latestSnapshot.settings,
      linkSnapshot: hop.kind === 'link' ? this.latestSnapshot.links[flow.linkIds[hop.linkIndex]] : null
    });
    const title = document.createElement('h3');
    title.className = 'processing-title';
    title.textContent = processing.title;
    const linkText = document.createElement('p');
    linkText.className = 'panel-hint';
    linkText.textContent = processing.linkText;
    const steps = document.createElement('ol');
    steps.className = 'processing-steps';
    steps.append(
      ...processing.steps.map((step) => {
        const item = document.createElement('li');
        item.textContent = step;
        return item;
      })
    );
    this.processingContainer.replaceChildren(title, linkText, steps);
  }
}
